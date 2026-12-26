// axiond.cpp — Axion v0.10 — backend C++17 (substitui o servidor Python).
//
// O QUE É: um único binário C++ que faz TUDO:
//   · HTTP server (sockets, threads) servindo o site Next estático
//   · API JSON: sessões, login user/pass (Bearer), memórias, health
//   · SSE streaming token a token chamando o llama.cpp (libllama embutida)
//   · Modo CODE (protocolo RUN:) com bloqueio de comandos perigosos + PTY
//   · /term — terminal web REAL (bash num PTY) p/ xterm.js
//     · Windows 10+ nativo (sem WSL): ConPTY pro /term, CreateProcess pro
//       RUN:/MCP:, Winsock2 pros sockets, curl.exe pro gateway (vem no SO)
//   · Memórias entre chats (extração automática + SQLite FTS5 p/ busca)
//   · Busca web (Bing/Wikipedia html + r.jina.ai como fallback de leitura)
//
// BUILD:  g++ -std=c++17 -O2 axiond.cpp -o axiond \
//           -I<llama.cpp>/include -I<llama.cpp>/ggml/include \
//           build/bin/libllama.so ... (ver COLD.sh / build.sh)
// BUILD (Windows): ver axion-windows/build.bat (MSVC ou MinGW) — a camada
//           _WIN32 aqui embaixo cuida de todo o POSIX que não existe lá.
//
// SPDX-License-Identifier: MIT
#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <csignal>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <deque>
#include <fcntl.h>
#include <fstream>
#include <functional>
#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <nlohmann/json.hpp>
#include <queue>
#include <regex>
#include <set>
#include <sqlite3.h>
#include <sstream>

#include <string>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

#ifndef _WIN32
// ------------------------------------------------------------------ POSIX
#include <dirent.h>
#include <netinet/in.h>
#include <netinet/tcp.h>   // v1.0.1: TCP_NODELAY/KEEPIDLE na conexão aceita
#include <pthread.h>
#include <poll.h>
#include <pwd.h>
#include <signal.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/utsname.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>

#ifdef __linux__
#include <pty.h>          // forkpty — terminal web de verdade
#endif

#else
// ================================================================== WINDOWS
// Camada compat: o axiond é POSIX de coração (nasceu no Termux). Aqui vivem os
// shims que fazem o MESMO código-fonte compilar/rodar nativo no Windows 10+,
// SEM WSL. Regras da casa:
//   · Tudo que é fd de processo/pipe vira um índice no registry FD_MAP (SOCKET
//     e HANDLE não cabem no mesmo int, e o código acima usa `int` pra tudo).
//   · poll() em socket usa Winsock2::select; poll() em HANDLE de pipe usa
//     PeekNamedPipe (bytes disponíveis) — o idioma do Windows.
//   · Rede do gateway segue por curl.exe via CreateProcess (idêntico ao fluxo
//     POSIX com fork+execlp: o -K com a chave fora do argv funciona igual).
//   · /term usa ConPTY (CreatePseudoConsole) + powershell/cmd no lugar de
//     forkpty+bash — xterm.js não sabe a diferença, VT é VT.
//   · O modelo local (llama.cpp) linka NORMALMENTE no Windows (a libllama
//     compila nativa) — mas o servidor também sobe em MODO GATEWAY (sem GGUF,
//     só provedores) quando não há modelo: o Windows do usuário não precisa
//     de GGUF pra usar o Axion com os provedores da rede.
#define NOMINMAX          // windows.h define max/min — quebra std::max/std::min
#include <winsock2.h>
#include <ws2tcpip.h>
#include <mstcpip.h>      // SIO_KEEPALIVE_VALS (keepalive curto)
#include <windows.h>
#include <conio.h>
#include <direct.h>       // _getcwd
#include <io.h>           // _open/_close/_write
#pragma comment(lib, "ws2_32.lib")

typedef int socklen_t;
#define MSG_NOSIGNAL    0
#define SHUT_WR         SD_SEND
#define STDERR_FILENO   2
#define STDOUT_FILENO   1
#define STDIN_FILENO    0
typedef int pid_t;

// ---- util Win (UTF-8 ⇄ UTF-16: argv/ambiente/console no Windows é wide) ----
static std::wstring to_wide(const std::string& s) {
    if (s.empty()) return std::wstring();
    int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), nullptr, 0);
    std::wstring w((size_t)n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), &w[0], n);
    return w;
}
static std::string to_utf8(const std::wstring& w) {
    if (w.empty()) return std::string();
    int n = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), nullptr, 0, nullptr, nullptr);
    std::string s((size_t)n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(), &s[0], n, nullptr, nullptr);
    return s;
}

// ---- registry de fds: 1..N; SOCKET e HANDLE moram na mesma tabela --------
// O código POSIX trata fd como int opaco e fecha com close(). Aqui TODO fd
// (socket aceito, pipe, PTY) entra na tabela e o int que circula é o id dela —
// o valor cru de SOCKET nunca aparece, então nunca há colisão.
struct WinFd {
    enum Kind { K_SOCK, K_PIPE, K_PTY } kind;
    SOCKET sock = INVALID_SOCKET;
    HANDLE rd = nullptr, wr = nullptr;   // K_PIPE/K_PTY: leitura/escrita
    HANDLE proc = nullptr;               // processo dono (kill/espera)
    HPCON con = nullptr;                 // K_PTY: pseudoconsole (resize/kill)
};
static std::unordered_map<int, WinFd> g_fdmap;
static std::mutex g_fdmap_m;
static std::atomic<int> g_fd_next{100};
static int fd_reg(WinFd f) {
    std::lock_guard<std::mutex> lk(g_fdmap_m);
    int id = g_fd_next.fetch_add(1);
    g_fdmap[id] = std::move(f);
    return id;
}
static bool fd_lookup(int fd, WinFd& out) {
    if (fd < 0) return false;
    std::lock_guard<std::mutex> lk(g_fdmap_m);
    auto it = g_fdmap.find(fd);
    if (it == g_fdmap.end()) return false;
    out = it->second;
    return true;
}
static void fd_drop(int fd) {
    std::lock_guard<std::mutex> lk(g_fdmap_m);
    g_fdmap.erase(fd);
}

// ---- sockets/server: ax_socket/ax_bind/ax_listen/ax_accept/ax_close -------
inline int ax_socket(int af, int type, int proto) {
    SOCKET s = ::socket(af, type, proto);
    if (s == INVALID_SOCKET) return -1;
    return fd_reg(WinFd{WinFd::K_SOCK, s, nullptr, nullptr, nullptr});
}
inline int ax_setsockopt(int fd, int lvl, int opt, const char* v, int len) {
    WinFd f;
    if (!fd_lookup(fd, f) || f.kind != WinFd::K_SOCK) return -1;
    return ::setsockopt(f.sock, lvl, opt, v, len);
}
inline int ax_bind(int fd, const struct sockaddr_in* a, int len) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    return ::bind(f.sock, (const sockaddr*)a, len);
}
inline int ax_listen(int fd, int backlog) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    return ::listen(f.sock, backlog);
}
inline int ax_accept(int fd) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    SOCKET c = ::accept(f.sock, nullptr, nullptr);
    if (c == INVALID_SOCKET) return -1;
    return fd_reg(WinFd{WinFd::K_SOCK, c, nullptr, nullptr, nullptr});
}
inline int ax_close(int fd) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    fd_drop(fd);
    if (f.kind == WinFd::K_SOCK) { ::closesocket(f.sock); return 0; }
    if (f.kind == WinFd::K_PTY && f.con) { ClosePseudoConsole(f.con); f.con = nullptr; }
    if (f.rd) CloseHandle(f.rd);
    if (f.wr && f.wr != f.rd) CloseHandle(f.wr);
    return 0;
}
inline int ax_shutdown_wr(int fd) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    return f.kind == WinFd::K_SOCK ? ::shutdown(f.sock, SD_SEND) : -1;
}

// ---- poll/read/write/send/recv (fd do registry: socket OU pipe) ------------
struct ax_pollfd { int fd; short events; short revents; };
#define AX_POLLIN 0x0001
static int ax_poll(ax_pollfd* pf, int n, int timeout_ms) {
    if (n != 1) return -1;                     // o axiond só usa poll de 1 fd
    WinFd f;
    if (!fd_lookup(pf->fd, f)) return -1;
    pf->revents = 0;
    if (f.kind == WinFd::K_SOCK) {
        fd_set rs; FD_ZERO(&rs); FD_SET(f.sock, &rs);
        struct timeval tv{timeout_ms / 1000, (timeout_ms % 1000) * 1000};
        int rc = ::select(0, &rs, nullptr, nullptr, &tv);
        if (rc > 0 && FD_ISSET(f.sock, &rs)) { pf->revents = AX_POLLIN; return 1; }
        return rc < 0 ? -1 : 0;
    }
    char peek[16]; DWORD got = 0;   // pipe/PTY: bytes esperando pra ler?
    if (!PeekNamedPipe(f.rd, peek, sizeof peek, &got, nullptr, nullptr)) return 0;
    if (got > 0) { pf->revents = AX_POLLIN; return 1; }
    return 0;
}
static int ax_read(int fd, char* buf, size_t len) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    if (f.kind == WinFd::K_SOCK) return ::recv(f.sock, buf, (int)len, 0);
    DWORD got = 0;
    if (!ReadFile(f.rd, buf, (DWORD)len, &got, nullptr)) return -1;
    return (int)got;
}
static int ax_write(int fd, const char* buf, size_t len) {
    WinFd f;
    if (!fd_lookup(fd, f)) return -1;
    if (f.kind == WinFd::K_SOCK) return ::send(f.sock, buf, (int)len, 0);
    DWORD put = 0;
    if (!WriteFile(f.wr, buf, (DWORD)len, &put, nullptr)) return -1;
    return (int)put;
}
#define ax_send(fd, b, l, f)  ax_write(fd, (const char*)(b), (size_t)(l))
#define ax_recv(fd, b, l, f)  ax_read(fd, (char*)(b), (size_t)(l))

// ---- processos: pid "de mentira" = fd K_PTY/K_PIPE dono do HANDLE --------
static bool ax_proc_alive(int fd) {
    WinFd f;
    if (!fd_lookup(fd, f) || !f.proc) return false;
    DWORD ec = 0;
    return GetExitCodeProcess(f.proc, &ec) && ec == STILL_ACTIVE;
}
static void ax_proc_kill(int fd) {   // kill -9 + reaping, idioma Windows
    WinFd f;
    if (fd_lookup(fd, f) && f.proc) {
        TerminateProcess(f.proc, 1);
        WaitForSingleObject(f.proc, 5000);
    }
}

// ---- ConPTY: /term com terminal DE VERDADE no Windows --------------------
// CreatePseudoConsole + powershell: o xterm.js fala VT100/UTF-8 e o ConPTY
// traduz — mesma experiência do forkpty+bash no Termux.
static bool ax_conpty_ok() {
    HMODULE k = GetModuleHandleW(L"kernel32.dll");
    return k && GetProcAddress(k, "CreatePseudoConsole") != nullptr;
}
// spawna o shell no ConPTY; devolve fd do "master" (leitura+escrita) e o
// processo vira dono do fd (ax_proc_alive/ax_proc_kill funcionam nele). -1 = falhou.
static int ax_conpty_spawn(const std::string& cmdline, const std::string& cwd,
                           int cols, int rows);
static bool ax_pty_resize(int fd, int cols, int rows);

// pipe() de mentira: par de fds no registry (os dois lados apontam pro mesmo
// registro — fechar UMA vez fecha o registro inteiro)
struct AxPipe { int rd, wr; };
static bool ax_pipe(AxPipe* out) {
    HANDLE r = nullptr, w = nullptr;
    SECURITY_ATTRIBUTES sa{sizeof sa, nullptr, TRUE};
    if (!CreatePipe(&r, &w, &sa, 0)) return false;
    out->rd = fd_reg(WinFd{WinFd::K_PIPE, 0, r, w, nullptr});
    out->wr = out->rd;   // mesmo registro: fechar UMA vez só (sem dup de tabela)
    return true;
}

// quoting cmd.exe: caminhos com espaço (C:\Users\...) precisam de aspas
static std::string win_q(const std::string& s) {
    std::string out = "\"";
    for (char c : s) {
        if (c == '"') out += '\\';
        out += c;
    }
    return out + "\"";
}
// CreateProcess com stdout/stderr capturados (o "popen" daqui)
static bool ax_spawn_capture(const std::string& cmdline, AxPipe* out_p,
                             AxPipe* err_p, const std::string& cwd = "");
// CreateProcess com stdin E stdout em pipes (MCP stdio)
static bool ax_spawn_pipes(const std::string& cmdline, AxPipe* in_p,
                           AxPipe* out_p, const std::string& cwd = "");

// ---- shims de filesystem/ambiente (o resto do código usa POSIX direto) ----
// mkdir/chmod/unlink/opendir/stat: o Windows tem _mkdir/_stat/_unlink e a
// ACL cuida do "0600" (não há chmod); opendir vira FindFirstFileW.
#define S_ISDIR(m)  (((m) & _S_IFDIR) != 0)
inline int ax_mkdir(const char* p, int) { return ::_mkdir(p); }         // ignora modo
inline int ax_chmod(const char*, int) { return 0; }                     // ACL já fecha
inline int ax_unlink(const char* p) { return ::_unlink(p); }
inline int ax_rename(const char* a, const char* b) { return ::rename(a, b); }
struct ax_dirent { std::string d_name; };
// lista diretório: mesmo contrato de list_dir/list_subdirs (nomes, sem . ..)
static std::vector<std::string> ax_listdir(const std::string& d);
#endif // _WIN32

#ifndef _WIN32
// ---- gêmeos POSIX dos shims: no Windows o registry resolve; aqui é direto --
struct ax_pollfd { int fd; short events; short revents; };
#define AX_POLLIN POLLIN
static int ax_poll(ax_pollfd* p, int n, int ms) {
    struct pollfd x{p->fd, p->events, 0};
    int rc = ::poll(&x, n, ms);
    p->revents = x.revents;
    return rc;
}
static int ax_read(int fd, char* buf, size_t len) { return (int)::read(fd, buf, len); }
static int ax_write(int fd, const char* buf, size_t len) { return (int)::write(fd, buf, len); }
static int ax_socket(int af, int t, int p) { return ::socket(af, t, p); }
static int ax_setsockopt(int fd, int l, int o, const char* v, int len) { return ::setsockopt(fd, l, o, v, len); }
static int ax_bind(int fd, const struct sockaddr_in* a, int len) { return ::bind(fd, (const sockaddr*)a, len); }
static int ax_listen(int fd, int b) { return ::listen(fd, b); }
static int ax_accept(int fd) { return ::accept(fd, nullptr, nullptr); }
static int ax_close(int fd) { return ::close(fd); }
static int ax_shutdown_wr(int fd) { return ::shutdown(fd, SHUT_WR); }
#define ax_send(fd, b, l, f)  ::send(fd, b, l, MSG_NOSIGNAL)
#define ax_recv(fd, b, l, f)  ::recv(fd, b, l, 0)
static bool ax_proc_alive(int pid) { return pid <= 0 || ::kill(pid, 0) == 0; }
static void ax_proc_kill(int pid) { if (pid > 0) { ::kill(pid, SIGKILL); int st; ::waitpid(pid, &st, 0); } }
struct AxPipe { int rd, wr; };
static bool ax_pipe(AxPipe* out) { int p[2]; if (::pipe(p) != 0) return false; out->rd = p[0]; out->wr = p[1]; return true; }
#define ax_mkdir(p, m)      ::mkdir(p, m)
#define ax_chmod(p, m)      ::chmod(p, m)
#define ax_unlink(p)        ::unlink(p)
#define ax_rename(a, b)     ::rename(a, b)
static std::vector<std::string> ax_listdir(const std::string& d) {
    std::vector<std::string> out;
    DIR* dp = ::opendir(d.c_str());
    if (!dp) return out;
    while (auto* e = ::readdir(dp)) {
        std::string n = e->d_name;
        if (n != "." && n != "..") out.push_back(n);
    }
    ::closedir(dp);
    return out;
}
static std::string ax_home() {
    if (const char* h = ::getenv("HOME"); h && *h) return h;
    if (passwd* pw = ::getpwuid(::getuid()); pw && pw->pw_dir) return pw->pw_dir;
    return ".";
}
static int ax_getpid() { return (int)::getpid(); }
static void ax_sleep_ms(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
static std::string ax_platform() {
    struct utsname un{};
    return ::uname(&un) == 0 ? std::string(un.sysname) + " " + un.machine
                             : std::string("desconhecido");
}
// dispositivo pro system prompt: Android (getprop) → Termux (uname) → desktop.
// (trim() ainda não existe neste ponto do arquivo: strippa na mão)
static std::string ax_str_strip(const char* p) {
    std::string s = p ? p : "";
    size_t a = s.find_first_not_of(" \t\r\n");
    if (a == std::string::npos) return "";
    size_t b = s.find_last_not_of(" \t\r\n");
    return s.substr(a, b - a + 1);
}
static std::string ax_host_device() {
    FILE* gp = ::popen("getprop ro.product.model 2>/dev/null", "r");
    char db[128] = {0};
    if (gp) {
        if (::fgets(db, sizeof db, gp)) {
            std::string m = ax_str_strip(db);
            if (!m.empty()) {
                FILE* gp2 = ::popen("getprop ro.product.brand 2>/dev/null", "r");
                std::string brand;
                if (gp2) {
                    char bb[128] = {0};
                    if (::fgets(bb, sizeof bb, gp2)) brand = ax_str_strip(bb);
                    ::pclose(gp2);
                }
                return (brand.empty() || brand == "tablet" ? "" : brand + " ") + m + " (Termux no Android)";
            }
        }
        ::pclose(gp);
    }
    struct utsname un;
    if (::uname(&un) == 0) return std::string(un.machine) + " (Termux)";
    return "desconhecido";
}
#endif
#ifdef _WIN32
static std::string ax_home() {
    if (const char* h = ::getenv("USERPROFILE"); h && *h) return h;
    if (const char* h = ::getenv("HOME"); h && *h) return h;   // git-bash etc.
    return ".";
}
static int ax_getpid() { return (int)GetCurrentProcessId(); }
static void ax_sleep_ms(int ms) { Sleep(ms); }
static std::string ax_platform() {
    // Windows: nome do SO + arch de compile-time (bom o bastante pro health)
#if defined(_M_X64) || defined(__x86_64__)
    return "Windows x64";
#elif defined(_M_ARM64) || defined(__aarch64__)
    return "Windows ARM64";
#elif defined(_M_IX86) || defined(__i386__)
    return "Windows x86";
#else
    return "Windows";
#endif
}
// dispositivo pro system prompt: nome do computador + SO (PowerShell nativo)
static std::string ax_host_device() {
    char buf[MAX_COMPUTERNAME_LENGTH + 1] = {0};
    DWORD sz = sizeof buf;
    std::string name = GetComputerNameA(buf, &sz) ? std::string(buf, sz) : "Windows";
    return name + " (" + ax_platform() + ", Windows nativo)";
}

// ---- implementações Windows (declarações lá em cima) ----------------------
static std::vector<std::string> ax_listdir(const std::string& d) {
    std::vector<std::string> out;
    std::wstring pat = to_wide(d) + L"\\*";
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW(pat.c_str(), &fd);
    if (h == INVALID_HANDLE_VALUE) return out;
    do {
        std::wstring n = fd.cFileName;
        if (n != L"." && n != L"..") out.push_back(to_utf8(n));
    } while (FindNextFileW(h, &fd));
    FindClose(h);
    std::sort(out.begin(), out.end());
    return out;
}

// núcleo CreateProcess: cmdline única + handles herdados → pipes
static bool ax_create_proc(const std::string& cmdline, HANDLE in_rd, HANDLE out_wr,
                           HANDLE err_wr, HANDLE* proc_out, const std::string& cwd) {
    STARTUPINFOW si{}; si.cb = sizeof si;
    PROCESS_INFORMATION pi{};
    // handles de stdin/stdout/stderr precisam ser MARCADOS herdáveis
    if (in_rd)   SetHandleInformation(in_rd, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT);
    if (out_wr)  SetHandleInformation(out_wr, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT);
    if (err_wr)  SetHandleInformation(err_wr, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT);
    si.dwFlags |= STARTF_USESTDHANDLES;
    si.hStdInput  = in_rd  ? in_rd  : GetStdHandle(STD_INPUT_HANDLE);
    si.hStdOutput = out_wr ? out_wr : GetStdHandle(STD_OUTPUT_HANDLE);
    si.hStdError  = err_wr ? err_wr : si.hStdOutput;
    std::wstring cmd = to_wide(cmdline);
    std::wstring wdir = to_wide(cwd);
    BOOL ok = CreateProcessW(nullptr, &cmd[0], nullptr, nullptr, TRUE,
                             CREATE_NO_WINDOW, nullptr,
                             wdir.empty() ? nullptr : wdir.c_str(), &si, &pi);
    if (!ok) return false;
    CloseHandle(pi.hThread);       // só o de processo interessa (espera/kill)
    *proc_out = pi.hProcess;
    return true;
}

// stdout+stderr capturados (o fork+dup2 do run_command/curl_req/popen_read)
static bool ax_spawn_capture(const std::string& cmdline, AxPipe* out_p,
                             AxPipe* err_p, const std::string& cwd) {
    // pipes nativos (não do registry: os dois lados pertencem ao processo)
    SECURITY_ATTRIBUTES sa{sizeof sa, nullptr, TRUE};
    HANDLE o_r = nullptr, o_w = nullptr, e_r = nullptr, e_w = nullptr;
    if (!CreatePipe(&o_r, &o_w, &sa, 0)) return false;
    if (!CreatePipe(&e_r, &e_w, &sa, 0)) { CloseHandle(o_r); CloseHandle(o_w); return false; }
    HANDLE proc = nullptr;
    if (!ax_create_proc(cmdline, nullptr, o_w, e_w, &proc, cwd)) {
        CloseHandle(o_r); CloseHandle(o_w); CloseHandle(e_r); CloseHandle(e_w);
        return false;
    }
    CloseHandle(o_w); CloseHandle(e_w);   // nossos duplicatas do lado escrita
    out_p->rd = fd_reg(WinFd{WinFd::K_PIPE, 0, o_r, nullptr, proc});
    out_p->wr = -1;
    err_p->rd = fd_reg(WinFd{WinFd::K_PIPE, 0, e_r, nullptr, proc});
    err_p->wr = -1;
    return true;
}

// stdin E stdout em pipes (MCP stdio; o fork+dup2 dos dois lados)
static bool ax_spawn_pipes(const std::string& cmdline, AxPipe* in_p,
                           AxPipe* out_p, const std::string& cwd) {
    SECURITY_ATTRIBUTES sa{sizeof sa, nullptr, TRUE};
    HANDLE i_r = nullptr, i_w = nullptr, o_r = nullptr, o_w = nullptr;
    if (!CreatePipe(&i_r, &i_w, &sa, 0)) return false;
    if (!CreatePipe(&o_r, &o_w, &sa, 0)) { CloseHandle(i_r); CloseHandle(i_w); return false; }
    HANDLE proc = nullptr;
    if (!ax_create_proc(cmdline, i_r, o_w, o_w, &proc, cwd)) {
        CloseHandle(i_r); CloseHandle(i_w); CloseHandle(o_r); CloseHandle(o_w);
        return false;
    }
    CloseHandle(i_r); CloseHandle(o_w);   // lados do filho morrem com o processo
    in_p->rd  = -1;
    in_p->wr  = fd_reg(WinFd{WinFd::K_PIPE, 0, nullptr, i_w, proc});
    out_p->rd = fd_reg(WinFd{WinFd::K_PIPE, 0, o_r, nullptr, proc});
    out_p->wr = -1;
    return true;
}

// ConPTY: o "forkpty" do Windows. powershell -i dentro de pseudoconsole;
// fd devolvido lê (saída do shell) e escreve (teclado) no mesmo registro.
static int ax_conpty_spawn(const std::string& cmdline, const std::string& cwd,
                           int cols, int rows) {
    if (!ax_conpty_ok()) return -1;
    HPCON con = nullptr;
    HANDLE in_rd = nullptr, in_wr = nullptr, out_rd = nullptr, out_wr = nullptr;
    SECURITY_ATTRIBUTES sa{sizeof sa, nullptr, TRUE};
    COORD sz{(short)std::max(10, std::min(cols, 500)), (short)std::max(4, std::min(rows, 200))};
    if (CreatePipe(&in_rd, &in_wr, &sa, 0) || CreatePipe(&out_rd, &out_wr, &sa, 0)) {
        if (in_rd) { CloseHandle(in_rd); CloseHandle(in_wr); in_rd = in_wr = nullptr; }
        if (out_rd) { CloseHandle(out_rd); CloseHandle(out_wr); out_rd = out_wr = nullptr; }
    }
    HRESULT hr = CreatePseudoConsole(sz, in_rd, out_wr, 0, &con);
    if (FAILED(hr) || !con) return -1;
    CloseHandle(in_rd); CloseHandle(out_wr);   // o ConPTY é o dono agora

    // STARTUPINFOEX com a lista de atributos do pseudoconsole
    STARTUPINFOEXW si{}; si.StartupInfo.cb = sizeof si;
    SIZE_T attr_sz = 0;
    InitializeProcThreadAttributeList(nullptr, 1, 0, &attr_sz);
    std::vector<char> attr_buf(attr_sz);
    si.lpAttributeList = (LPPROC_THREAD_ATTRIBUTE_LIST)attr_buf.data();
    if (!InitializeProcThreadAttributeList(si.lpAttributeList, 1, 0, &attr_sz) ||
        !UpdateProcThreadAttribute(si.lpAttributeList, 0,
                                   PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, con,
                                   sizeof con, nullptr, nullptr)) {
        ClosePseudoConsole(con);
        return -1;
    }
    PROCESS_INFORMATION pi{};
    std::wstring cmd = to_wide(cmdline);
    std::wstring wdir = to_wide(cwd);
    std::wstring full = wdir.empty() ? cmd : wdir + L"; " + cmd;  // (cwd via lpCurrentDirectory abaixo)
    BOOL ok = CreateProcessW(nullptr, &cmd[0], nullptr, nullptr, FALSE,
                             EXTENDED_STARTUPINFO_PRESENT, nullptr,
                             wdir.empty() ? nullptr : wdir.c_str(),
                             (STARTUPINFOW*)&si, &pi);
    DeleteProcThreadAttributeList(si.lpAttributeList);
    if (!ok) { ClosePseudoConsole(con); return -1; }
    CloseHandle(pi.hThread);
    WinFd f{WinFd::K_PTY, 0, out_rd, in_wr, pi.hProcess, con};
    return fd_reg(std::move(f));
}

static bool ax_pty_resize(int fd, int cols, int rows) {
    WinFd f;
    if (!fd_lookup(fd, f) || !f.con) return false;
    COORD sz{(short)std::max(10, std::min(cols, 500)), (short)std::max(4, std::min(rows, 200))};
    return ResizePseudoConsole(f.con, sz) == S_OK;
}
#endif

// ------------------------------------------------------------------ util
using json = nlohmann::json;
using Clock = std::chrono::steady_clock;
static std::atomic<bool> g_stop{false};
// flag de parada POR TURNO — /api/stop usa este (zerado a cada turno). O g_stop virou
// só de desligamento: antes, o "parar" da UI matava os listeners e derrubava o axiond.
static std::atomic<bool> g_turn_stop{false};

static std::string now_iso() {
    char buf[40];
    std::time_t t = std::time(nullptr);
    std::tm tm{};
#ifdef _WIN32
    localtime_s(&tm, &t);          // MSVC/MinGW: args invertidos do localtime_r
#else
    localtime_r(&t, &tm);
#endif
    std::strftime(buf, sizeof buf, "%Y-%m-%dT%H:%M:%S", &tm);
    return buf;
}

static double now_ts() {
    return std::chrono::duration<double>(Clock::now().time_since_epoch()).count();
}

static std::string file_slurp(const std::string& p) {
    std::ifstream f(p, std::ios::binary);
    if (!f) return "";
    std::ostringstream ss;
    ss << f.rdbuf();
    return ss.str();
}

static bool file_exists(const std::string& p) {
    struct stat st{};
    return ::stat(p.c_str(), &st) == 0;
}

static void file_spit(const std::string& p, const std::string& data) {
    std::string tmp = p + ".tmp";
    std::ofstream f(tmp, std::ios::binary | std::ios::trunc);
    f << data;
    f.close();
    ::rename(tmp.c_str(), p.c_str());
}

static std::string trim(const std::string& s) {
    size_t a = s.find_first_not_of(" \t\r\n");
    if (a == std::string::npos) return "";
    size_t b = s.find_last_not_of(" \t\r\n");
    return s.substr(a, b - a + 1);
}

static std::vector<std::string> split(const std::string& s, char d) {
    std::vector<std::string> out;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, d)) out.push_back(item);
    return out;
}

static std::string to_lower(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), ::tolower);
    return s;
}

static bool starts_with(const std::string& s, const std::string& p) {
    return s.size() >= p.size() && s.compare(0, p.size(), p) == 0;
}

static bool ends_with(const std::string& s, const std::string& p) {
    return s.size() >= p.size() && s.compare(s.size() - p.size(), p.size(), p) == 0;
}

static std::string sha1_hex(const std::string& data);   // impl no fim (mini SHA-1)

static std::string gen_id(size_t n = 12) {
    static const char* hex = "0123456789abcdef";
    std::string out;
    unsigned rnd = 0;
    for (size_t i = 0; i < n; i++) {
        if (rnd < 16) rnd = (unsigned)::rand() | 0x10000u;
        out += hex[(rnd >> (4 * ((i * 3) % 8))) & 15];
        rnd >>= 2;
    }
    return out;
}

// substitui UTF-8-safe (não quebra multibyte no meio)
static std::string replace_all(std::string s, const std::string& a, const std::string& b) {
    if (a.empty()) return s;
    size_t pos = 0;
    while ((pos = s.find(a, pos)) != std::string::npos) {
        s.replace(pos, a.size(), b);
        pos += b.size();
    }
    return s;
}

static std::string json_escape(const std::string& s) {
    std::ostringstream o;
    for (unsigned char c : s) {
        switch (c) {
            case '"':  o << "\\\""; break;
            case '\\': o << "\\\\"; break;
            case '\b': o << "\\b";  break;
            case '\f': o << "\\f";  break;
            case '\n': o << "\\n";  break;
            case '\r': o << "\\r";  break;
            case '\t': o << "\\t";  break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof buf, "\\u%04x", c);
                    o << buf;
                } else o << c;
        }
    }
    return o.str();
}

static std::string url_decode(std::string s) {
    std::string out;
    out.reserve(s.size());
    for (size_t i = 0; i < s.size(); i++) {
        if (s[i] == '%' && i + 2 < s.size()) {
            int v = 0;
            if (std::sscanf(s.substr(i + 1, 2).c_str(), "%2x", &v) == 1) {
                out += (char)v;
                i += 2;
                continue;
            }
        } else if (s[i] == '+') { out += ' '; continue; }
        out += s[i];
    }
    return out;
}

// codifica só o necessário p/ query string
static std::string url_encode(const std::string& s) {
    std::ostringstream o;
    for (unsigned char c : s) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
            c == '-' || c == '_' || c == '.' || c == '~') o << c;
        else { char buf[8]; std::snprintf(buf, sizeof buf, "%%%02X", c); o << buf; }
    }
    return o.str();
}

static std::string getenv_str(const char* k, const std::string& dflt) {
    const char* v = ::getenv(k);
    return (v && *v) ? std::string(v) : dflt;
}

static int getenv_int(const char* k, int dflt) {
    const char* v = ::getenv(k);
    return (v && *v) ? atoi(v) : dflt;
}

// ------------------------------------------------------------------ config
// v1.0.1 "STREAM QUE NÃO CAI MAIS": 5 fixes no fim da linha do "unexpected end of stream"
//   1. heartbeat SSE (": hb") — stream nunca fica mudo >10s (busca/provedor lento);
//   2. mutex de write — heartbeat nunca intercala frames com o turno;
//   3. Connection: close HONESTO em toda resposta (handle_conn atende UM request
//      e fecha — keep-alive no header era promessa falsa, matava pool do client);
//   4. close_grace(): FIN + dreno antes do close — RST nunca mais;
//   5. try/catch: exceção num turno era std::terminate e DERRUBAVA O DAEMON
//      inteiro (todas as conexões caiam juntas). Agora: evento error+done,
//      log em ~/Axion/axiond_errors.log, daemon continua vivo.
static const char* VERSION = "1.2.1";
struct Config {
    std::string axion_dir;      // ~/Axion (ou AXION_DIR)
    std::string model_path;     // GGUF
    std::string site_dir;       // out/ do Next (estático)
    std::string host = "0.0.0.0";
    std::vector<int> ports;
    int threads = 4;
    int ctx = 8192;
    int n_gpu_layers = 0;
    bool auth = true;
    int limit_s = 10;
    int max_hist = 24;
    int cmd_timeout_s = 45;
    std::string extra_origins = "*";
    std::string shell = "/bin/bash";
    std::string device = "Android (Termux)";   // detectado no boot (ro.product.model)
};
static Config CFG;

// ------------------------------------------------------------------ mini SHA-1 (API keys)
namespace mini_sha1 {
inline void process(unsigned st[5], const unsigned char* p, size_t n) {
    unsigned w[80], a, b, c, d, e, k, t, i, j;
    while (n >= 64) {
        for (i = 0; i < 16; i++)
            w[i] = (p[4*i]<<24)|(p[4*i+1]<<16)|(p[4*i+2]<<8)|p[4*i+3];
        for (i = 16; i < 80; i++) {
            t = w[i-3]^w[i-8]^w[i-14]^w[i-16];
            w[i] = (t<<1)|(t>>31);
        }
        a=st[0]; b=st[1]; c=st[2]; d=st[3]; e=st[4];
        for (i = 0; i < 80; i++) {
            if (i < 20)      { k=0x5A827999; t=((b&c)|((~b)&d)); }
            else if (i < 40) { k=0x6ED9EBA1; t=(b^c^d); }
            else if (i < 60) { k=0x8F1BBCDC; t=((b&c)|(b&d)|(c&d)); }
            else             { k=0xCA62C1D6; t=(b^c^d); }
            t += ((a<<5)|(a>>27)) + e + w[i] + k;
            e=d; d=c; c=((b<<30)|(b>>2)); b=a; a=t;
        }
        st[0]+=a; st[1]+=b; st[2]+=c; st[3]+=d; st[4]+=e;
        p += 64; n -= 64;
    }
}
inline std::string hex(const std::string& msg) {
    unsigned st[5] = {0x67452301,0xEFCDAB89,0x98BADCFE,0x10325476,0xC3D2E1F0};
    size_t total = msg.size();
    std::string pad = msg + (char)0x80;
    while (pad.size() % 64 != 56) pad += '\0';
    unsigned long long bits = (unsigned long long)total * 8;
    for (int i = 7; i >= 0; i--) pad += (char)((bits >> (8*i)) & 0xff);
    process(st, (const unsigned char*)pad.data(), pad.size());
    char out[41];
    for (int i = 0; i < 5; i++) std::snprintf(out + i*8, 9, "%08x", st[i]);
    return std::string(out, 40);
}
} // namespace mini_sha1
static std::string sha1_hex(const std::string& data) { return mini_sha1::hex(data); }

// ------------------------------------------------------------------ llama.cpp embed
#include "llama.h"

struct GenParams {
    float temp = 0.7f;
    int max_tokens = 1024;
    // v1.1 — nível de raciocínio unificado ("" = não mexer; low|medium|high).
    std::string effort;
    // imagens anexas à ÚLTIMA mensagem do usuário (mime, base64) — vision/paleta.
    // O motor local ignora; os adapters de provedor que suportam visão usam.
    std::vector<std::pair<std::string, std::string>> imgs;
};

class LlamaEngine {
    // cache KV do prefixo comum (system prompt): reprocessar 1-2k tokens de prompt
    // a cada mensagem era o maior custo oculto. Guardamos os tokens e o estado do
    // cache — quando o novo prompt começa com o mesmo prefixo, só decodificamos o
    // que faltar (llama_state_seq_* copia/restaura o KV do seq 0).
    std::vector<llama_token> kv_prefix_;
    std::vector<uint8_t> kv_state_;
    size_t kv_state_size_ = 0;

public:
    bool init(const std::string& model, int threads, int ctx, int ngpu) {
        llama_backend_init();
        llama_log_set([](ggml_log_level lvl, const char* msg, void* ud){
            (void)ud;
            if (lvl == GGML_LOG_LEVEL_ERROR) std::cerr << "[llama] " << msg;
        }, nullptr);
        // silenciar o spam de info (a UI mostra o que importa)
        auto mmc = llama_model_default_params();
        model_ = llama_model_load_from_file(model.c_str(), mmc);
        if (!model_) return false;
        if (ngpu > 0) { /* n_gpu_layers vive nos model params em builds novas */ }
        auto ctxc = llama_context_default_params();
        ctxc.n_ctx = (unsigned)ctx;
        ctxc.n_batch = (unsigned)std::min<int>(ctx, 2048);   // batch lógico em fatias
        ctxc.n_ubatch = 512;                 // fatia física: menos RAM em pico, mesmo teto
        ctxc.n_threads = (unsigned)threads;
        ctxc.n_threads_batch = (unsigned)threads;
        // KV quantizado q8_0: mesma precisão prática, ~44% menos RAM de cache
        ctxc.type_k = GGML_TYPE_Q8_0;
        ctxc.type_v = GGML_TYPE_Q8_0;
        ctxc.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_ENABLED;   // CPU: kernel mais rápido e leve
        ctx_ = llama_init_from_model(model_, ctxc);
        if (!ctx_) return false;
        n_ctx_ = ctx;
        // vocabulário p/ template
        tps_ = llama_model_get_vocab(model_);
        return true;
    }

    // aplica chat template do próprio modelo (Qwen é ChatML) via API oficial
    std::string apply_chat_template(const json& msgs, bool add_assistant) {
        std::vector<llama_chat_message> chat;
        std::vector<std::string> keep;          // buffers vivos: PAPEL e conteúdo (o role
        keep.reserve(msgs.size() * 2);          // temporário morria antes da chamada!)
        for (auto& m : msgs) {
            std::string role = "user", content;
            if (m.is_object()) {
                if (m.contains("role") && m["role"].is_string()) role = m["role"].get<std::string>();
                if (m.contains("content") && m["content"].is_string()) content = m["content"].get<std::string>();
            }
            keep.push_back(std::move(role));
            keep.push_back(std::move(content));
            chat.push_back({keep[keep.size() - 2].c_str(), keep[keep.size() - 1].c_str()});
        }
        int32_t need = llama_chat_apply_template(nullptr, chat.data(), chat.size(),
                                                 add_assistant, nullptr, 0);
        if (need < 0) return "";
        std::string out(need + 1, '\0');
        int32_t got = llama_chat_apply_template(nullptr, chat.data(), chat.size(),
                                                add_assistant, out.data(), (int32_t)out.size());
        if (got < 0) return "";
        out.resize(got);
        return out;
    }

    std::string detok(const std::vector<llama_token>& toks) {
        std::string out;
        for (auto t : toks) {
            char buf[256];
            int n = llama_token_to_piece(tps_, t, buf, sizeof buf, 0, false);
            if (n > 0) out.append(buf, n);
        }
        return out;
    }

    bool busy() { std::lock_guard<std::mutex> lk(gen_lock_, std::adopt_lock); return false; }
    // busy(): mantido simples — a UI pergunta ao lock via health

    // gera com callback por delta; retorna texto completo.
    // keep_prefix: parte inicial do prompt que NUNCA pode ser cortada (o system
    // prompt/identidade). Quando a janela estoura, o corte antigo jogava fora o
    // COMEÇO do prompt — o modelo perdia a identidade inteira e "virava o
    // usuário" (bug real do modo Code, onde o prompt é o mais longo). Agora o
    // prefixo é preservado e o que sai é o histórico mais antigo (meio).
    std::string generate(const std::string& prompt, const GenParams& p,
                         const std::function<bool(const std::string&)>& on_delta,
                         std::string* err = nullptr,
                         const std::string& keep_prefix = "") {
        std::lock_guard<std::mutex> lk(gen_lock_);
        double t0 = now_ts();
        std::vector<llama_token> toks = tokenize(prompt, true);
        if ((int)toks.size() >= n_ctx_ - 16) {           // janela estourou
            const size_t budget = (size_t)(n_ctx_ - 32);
            bool kept_prefix = false;
            if (!keep_prefix.empty() && prompt.size() > keep_prefix.size() &&
                prompt.compare(0, keep_prefix.size(), keep_prefix) == 0) {
                // preserva o system prompt (identidade) e descarta o histórico velho
                std::vector<llama_token> head = tokenize(keep_prefix, true);
                std::vector<llama_token> tail = tokenize(prompt.substr(keep_prefix.size()), false);
                if (head.size() + 8 < budget && tail.size() > budget - head.size()) {
                    size_t drop = tail.size() - (budget - head.size());
                    tail.erase(tail.begin(), tail.begin() + (long)drop);
                    toks = head;
                    toks.insert(toks.end(), tail.begin(), tail.end());
                    kept_prefix = true;
                }
            }
            if (!kept_prefix) {
                size_t drop = toks.size() - budget;
                if (drop < toks.size()) toks.erase(toks.begin(), toks.begin() + (long)drop);
            }
            // janela cortada à mão: o cache do prefixo não serve mais
            kv_prefix_.clear(); kv_state_.clear(); kv_state_size_ = 0;
            llama_memory_clear(llama_get_memory(ctx_), true);
        }
        // cache do prefixo: reaproveita o system prompt (e começo igual da conversa)
        size_t reuse = 0;
        if (!kv_prefix_.empty() && toks.size() > kv_prefix_.size()
            && std::equal(kv_prefix_.begin(), kv_prefix_.end(), toks.begin())) {
            reuse = kv_prefix_.size();
            llama_state_seq_set_data(ctx_, kv_state_.data(), kv_state_size_, 0);
            llama_memory_seq_rm(llama_get_memory(ctx_), 0, reuse, -1);
        } else {
            llama_memory_clear(llama_get_memory(ctx_), true);
        }
        std::string emitted;
        std::vector<llama_token> gen;
        // decode do prompt em fatias de ubatch: pico de RAM controlado
        for (size_t off = reuse; off < toks.size(); off += 512) {
            int n = (int)std::min<size_t>(512, toks.size() - off);
            if (llama_decode(ctx_, llama_batch_get_one(toks.data() + off, n)) != 0) {
                if (err) *err = "decode do prompt falhou";
                return "";
            }
        }
        // chain oficial: top-k 20 → top-p 0.8 → temp → dist (mesma sopa do Python)
        // guarda o KV do prompt decodificado: o próximo turno começa com este mesmo
        // prefixo (system + histórico) e só decodifica o que faltar
        if (toks.size() <= (size_t)std::max(1024, n_ctx_ / 2)) {
            size_t need = llama_state_seq_get_data(ctx_, nullptr, 0, 0);
            if (need > 0 && need < 512u * 1024 * 1024) {
                try {
                    kv_state_.resize(need);
                    llama_state_seq_get_data(ctx_, kv_state_.data(), kv_state_size_ = need, 0);
                    kv_prefix_ = toks;
                } catch (...) { kv_prefix_.clear(); kv_state_.clear(); kv_state_size_ = 0; }
            }
        }
        llama_sampler* chain = llama_sampler_chain_init(llama_sampler_chain_default_params());
        llama_sampler_chain_add(chain, llama_sampler_init_top_k(20));
        llama_sampler_chain_add(chain, llama_sampler_init_top_p(0.8f, 1));
        llama_sampler_chain_add(chain, llama_sampler_init_temp(p.temp > 0.01f ? p.temp : 0.01f));
        if (p.temp <= 0.01f) {   // temp 0 = greedy
            llama_sampler_chain_add(chain, llama_sampler_init_greedy());
        }
        llama_sampler_chain_add(chain, llama_sampler_init_dist((uint32_t)::rand()));
        static const std::string MRK = "|im_end|>";  // também pega o <|im_end|> textual
        std::string held;                            // pedaço segurado (talvez começo do marker)
        bool marker_hit = false;
        for (int step = 0; step < p.max_tokens && !g_turn_stop.load(); step++) {
            if ((int)(toks.size() + gen.size()) >= n_ctx_ - 2) break;
            llama_token tok = llama_sampler_sample(chain, ctx_, -1);
            if (llama_vocab_is_eog(tps_, tok)) break;
            // pedaços de tokens especiais (ex: "<|im_end|>") não viram texto
            if (llama_vocab_is_control(tps_, tok)) continue;
            gen.push_back(tok);
            char buf[256];
            int n = llama_token_to_piece(tps_, tok, buf, sizeof buf, 0, false);
            if (n > 0) {
                std::string piece = held + std::string(buf, n);
                held.clear();
                // marker completo no meio? corta e para (checa os 3 formatos)
                for (const std::string& m : {std::string("<|im_end|>"), std::string("<|im_start|>"), MRK}) {
                    size_t mp = piece.find(m);
                    if (mp != std::string::npos) { piece = piece.substr(0, mp); marker_hit = true; break; }
                }
                // fim é prefixo de algum marker? segura esse pedaço até a próxima rodada
                for (const std::string& m : {std::string("<|im_end|>"), std::string("<|im_start|>"), MRK}) {
                    size_t maxk = std::min(m.size() - 1, piece.size());
                    for (size_t k = maxk; k >= 1; k--) {
                        if (m.compare(0, k, piece.substr(piece.size() - k)) == 0) {
                            held = piece.substr(piece.size() - k);
                            piece = piece.substr(0, piece.size() - k);
                            break;
                        }
                    }
                    if (!held.empty()) break;
                }
                if (!piece.empty()) {
                    emitted += piece;
                    bool keep = true;
                    if (on_delta) keep = on_delta(piece);
                    if (!keep) break;                // cliente desconectou — poupa CPU
                }
            }
            if (marker_hit) break;
            if (llama_decode(ctx_, llama_batch_get_one(&gen.back(), 1)) != 0) break;
        }
        if (!held.empty()) emitted += held;          // nunca completou marker: era texto real
        // saneamento final: qualquer ocorrência de fim-de-turno textual
        for (const std::string m : {"<|im_end|>", "<|im_start|>", "|<|im_end|>", "|im_end|>"}) {
            for (size_t p; (p = emitted.find(m)) != std::string::npos; )
                emitted = emitted.substr(0, p) + emitted.substr(p + m.size());
        }
        while (!emitted.empty() && (emitted.back() == '<' || emitted.back() == '|' || emitted.back() == ' '))
            emitted.pop_back();
        llama_sampler_free(chain);
        double dt = now_ts() - t0;
        last_stats_ = json{{"in", (int)toks.size()}, {"out", (int)gen.size()},
                           {"s", std::round(dt * 10) / 10},
                           {"tok_s", gen.empty() || dt <= 0 ? 0.0 : std::round(gen.size() / dt * 10) / 10}};
        return emitted;
    }

    json stats() const { return last_stats_; }
    ~LlamaEngine() {
        if (ctx_) llama_free(ctx_);
        if (model_) llama_model_free(model_);
        llama_backend_free();
    }

private:
    llama_model* model_ = nullptr;
    llama_context* ctx_ = nullptr;
    const llama_vocab* tps_ = nullptr;
    int n_ctx_ = 4096;
    json last_stats_ = json::object();
    std::mutex gen_lock_;

public:
    // tokeniza texto (add_special só no prompt inteiro; pedaços não)
    std::vector<llama_token> tokenize(const std::string& s, bool add_special) {
        int32_t cap = (int32_t)(s.size() / 2 + 16);
        std::vector<llama_token> out(cap);
        int32_t n = llama_tokenize(tps_, s.data(), (int32_t)s.size(), out.data(), cap,
                                   add_special, false);
        if (n < 0) {
            out.resize((size_t)(-n));
            n = llama_tokenize(tps_, s.data(), (int32_t)s.size(), out.data(),
                               (int32_t)out.size(), add_special, false);
        }
        out.resize(n < 0 ? 0 : (size_t)n);
        return out;
    }
};

// ------------------------------------------------------------------ LiteRT-LM engine (dlopen)
// v1.2 — o Axion fala DOIS dialetos de modelo:
//   · .gguf     → LlamaEngine (llama.cpp embutido, como sempre)
//   · .litertlm/.task → LiteRtEngine: runtime da Google (LiteRT-LM) carregado
//     com dlopen quando presente. É o motor que acelera em GPU (delegate) e
//     NPU — Gemma 4 E2B roda MUITO mais rápido que GGUF/Qwen no mesmo aparelho
//     (teste real do usuário no A57 5G). O binário não LINKA com a lib: sem o
//     .so o Axion segue no llama.cpp — nada quebra.
// Headers vendados em axion-cpp/litert/ (Apache-2.0, Google). O .so vem do
// scripts/fetch_litertlm.sh (wheel pip no Linux; AAR no Termux).
#ifndef AXION_LITERT_DYNAMIC
#define AXION_LITERT_DYNAMIC 1
#endif
#if AXION_LITERT_DYNAMIC
#include <dlfcn.h>
#include "litert/engine.h"

// path do executável (argv[0]) — setado no main; resolve o liblitert-lm.so
// relativo ao binário do axiond (axion-cpp/litert/liblitert-lm.so)
static std::string g_exe_path;
static std::string exe_dir() {
    if (!g_exe_path.empty()) {
        size_t p = g_exe_path.find_last_of('/');
        if (p != std::string::npos) return g_exe_path.substr(0, p);
    }
    return std::string(".");
}

class LiteRtEngine {
    // dlopen: o mesmo axiond roda em máquinas com e sem o runtime LiteRT.
    void* lib_ = nullptr;
    LiteRtLmEngine* eng_ = nullptr;
    int n_ctx_ = 4096;
    json last_stats_ = json::object();
    std::mutex gen_lock_;
    std::string last_err_;

    // ponteiros das funções da API C (resolvidos no init)
    LiteRtLmStatusCode (*f_get_api_version)(int*, int*, int*) = nullptr;
    LiteRtLmStatusCode (*f_settings_create)(const char*, const char*, const char*, const char*, LiteRtLmEngineSettings**) = nullptr;
    void                (*f_settings_delete)(LiteRtLmEngineSettings*) = nullptr;
    LiteRtLmStatusCode (*f_settings_set_threads)(LiteRtLmEngineSettings*, int) = nullptr;
    LiteRtLmStatusCode (*f_settings_set_max_tokens)(LiteRtLmEngineSettings*, int) = nullptr;
    LiteRtLmStatusCode (*f_engine_create)(const LiteRtLmEngineSettings*, LiteRtLmEngine**) = nullptr;
    void                (*f_engine_delete)(LiteRtLmEngine*) = nullptr;
    LiteRtLmStatusCode (*f_session_create)(LiteRtLmEngine*, LiteRtLmSession**) = nullptr;
    void                (*f_session_delete)(LiteRtLmSession*) = nullptr;
    LiteRtLmStatusCode (*f_input_create)(LiteRtLmInputDataType, const void*, size_t, LiteRtLmInputData**) = nullptr;
    void                (*f_input_delete)(LiteRtLmInputData*) = nullptr;
    LiteRtLmStatusCode (*f_session_run_prefill)(LiteRtLmSession*, const LiteRtLmInputData* const*, size_t) = nullptr;
    LiteRtLmStatusCode (*f_session_run_decode_async)(LiteRtLmSession*, LiteRtLmStreamCallback, void*) = nullptr;
    LiteRtLmStatusCode (*f_session_cancel)(LiteRtLmSession*) = nullptr;
    const char*         (*f_chunk_get_text)(const LiteRtLmStreamChunk*) = nullptr;
    bool                (*f_chunk_is_final)(const LiteRtLmStreamChunk*) = nullptr;
    LiteRtLmStatusCode (*f_chunk_get_error)(const LiteRtLmStreamChunk*, const char**) = nullptr;

    template <typename T>
    T sym(const char* name) {
        void* p = dlsym(lib_, name);
        if (!p) { last_err_ = std::string("LiteRT: símbolo ausente ") + name; }
        return reinterpret_cast<T>(p);
    }

    static LiteRtEngine* g_cb_engine;   // turno atual (generate é serializado)

public:
    bool available() const { return lib_ != nullptr; }
    std::string last_error() const { return last_err_; }

    bool init(const std::string& model, int threads, int ctx, bool want_gpu) {
        // 1) dlopen no runtime (axion-cpp/litert/liblitert-lm.so, ou path no env)
        std::string path = getenv_str("AXION_LITERT_LIB",
            // relativo ao executável: axion-cpp/litert/liblitert-lm.so
            exe_dir() + "/litert/liblitert-lm.so");
        lib_ = dlopen(path.c_str(), RTLD_NOW | RTLD_LOCAL);
        if (!lib_) {
            // fallback: LD_LIBRARY_PATH do sistema
            lib_ = dlopen("liblitert-lm.so", RTLD_NOW | RTLD_LOCAL);
        }
        if (!lib_) { last_err_ = "LiteRT: runtime ausente (" + std::string(dlerror() ? dlerror() : "?") + ")"; return false; }
        // 2) versão da API: recusa major diferente (ABI incompatível)
        f_get_api_version = sym<decltype(f_get_api_version)>("litert_lm_get_api_version");
        if (!f_get_api_version) return false;
        int maj = 0, min = 0, pat = 0;
        if (f_get_api_version(&maj, &min, &pat) != kLiteRtLmStatusOk || maj != LITERT_LM_C_API_VERSION_MAJOR) {
            last_err_ = "LiteRT: API v" + std::to_string(maj) + "." + std::to_string(min) + " incompatível";
            return false;
        }
        // 3) resolve o resto da API que usamos
        f_settings_create    = sym<decltype(f_settings_create)>("litert_lm_engine_settings_create");
        f_settings_delete    = sym<decltype(f_settings_delete)>("litert_lm_engine_settings_delete");
        f_settings_set_threads = sym<decltype(f_settings_set_threads)>("litert_lm_engine_settings_set_num_threads");
        f_settings_set_max_tokens = sym<decltype(f_settings_set_max_tokens)>("litert_lm_engine_settings_set_max_num_tokens");
        f_engine_create      = sym<decltype(f_engine_create)>("litert_lm_engine_create");
        f_engine_delete      = sym<decltype(f_engine_delete)>("litert_lm_engine_delete");
        f_session_create     = sym<decltype(f_session_create)>("litert_lm_engine_create_session");
        f_session_delete     = sym<decltype(f_session_delete)>("litert_lm_session_delete");
        f_input_create       = sym<decltype(f_input_create)>("litert_lm_input_data_create");
        f_input_delete       = sym<decltype(f_input_delete)>("litert_lm_input_data_delete");
        f_session_run_prefill= sym<decltype(f_session_run_prefill)>("litert_lm_session_run_prefill");
        f_session_run_decode_async = sym<decltype(f_session_run_decode_async)>("litert_lm_session_run_decode_async");
        f_session_cancel     = sym<decltype(f_session_cancel)>("litert_lm_session_cancel_process");
        f_chunk_get_text     = sym<decltype(f_chunk_get_text)>("litert_lm_stream_chunk_get_text");
        f_chunk_is_final     = sym<decltype(f_chunk_is_final)>("litert_lm_stream_chunk_is_final");
        f_chunk_get_error    = sym<decltype(f_chunk_get_error)>("litert_lm_stream_chunk_get_error");
        if (!f_settings_create || !f_engine_create || !f_session_create || !f_input_create
            || !f_session_run_prefill || !f_session_run_decode_async || !f_chunk_get_text) return false;
        // 4) settings: modelo + backend. GPU: "gpu" no backend_str (delegate
        //    LiteRT); sem GPU o default (CPU/XNNPACK) cobre.
        LiteRtLmEngineSettings* st = nullptr;
        const char* backend = want_gpu ? "gpu" : nullptr;
        if (f_settings_create(model.c_str(), nullptr, nullptr, backend, &st) != kLiteRtLmStatusOk || !st) {
            if (want_gpu) {  // tenta de novo sem GPU
                if (f_settings_create(model.c_str(), nullptr, nullptr, nullptr, &st) != kLiteRtLmStatusOk || !st) {
                    last_err_ = "LiteRT: engine_settings_create falhou"; return false;
                }
            } else { last_err_ = "LiteRT: engine_settings_create falhou"; return false; }
        }
        if (threads > 0 && f_settings_set_threads) f_settings_set_threads(st, threads);
        if (ctx > 0 && f_settings_set_max_tokens) f_settings_set_max_tokens(st, ctx);
        n_ctx_ = ctx;
        // 5) engine
        if (f_engine_create(st, &eng_) != kLiteRtLmStatusOk || !eng_) {
            f_settings_delete(st);
            last_err_ = "LiteRT: engine_create falhou (modelo corrompido? .so da plataforma errada?)";
            return false;
        }
        f_settings_delete(st);
        return true;
    }

    // gera com callback por delta; MESMA assinatura da LlamaEngine.generate —
    // o resto do axiond não sabe qual motor está falando.
    std::string generate(const std::string& prompt, const GenParams& p,
                         const std::function<bool(const std::string&)>& on_delta,
                         std::string* err = nullptr,
                         const std::string& keep_prefix = "") {
        (void)keep_prefix;   // LiteRT gerencia o contexto internamente
        (void)p;
        std::lock_guard<std::mutex> lk(gen_lock_);
        double t0 = now_ts();
        std::string emitted;
        if (!eng_) { if (err) *err = last_err_.empty() ? "LiteRT não inicializado" : last_err_; return ""; }
        // sessão nova por turno: cancel invalida a sessão (API) e evita
        // estado entre turnos
        LiteRtLmSession* sess = nullptr;
        if (f_session_create(eng_, &sess) != kLiteRtLmStatusOk || !sess) {
            if (err) *err = "LiteRT: create_session falhou"; return "";
        }
        // input de texto via factory oficial (a struct é opaca na ABI C)
        LiteRtLmInputData* in = nullptr;
        if (f_input_create(kLiteRtLmInputDataTypeText, prompt.data(), prompt.size(), &in)
                != kLiteRtLmStatusOk || !in) {
            if (err) *err = "LiteRT: input_data_create falhou";
            f_session_delete(sess); return "";
        }
        const LiteRtLmInputData* inputs[] = { in };
        if (f_session_run_prefill(sess, inputs, 1) != kLiteRtLmStatusOk) {
            if (err) *err = "LiteRT: prefill falhou (contexto estourado? reduza o histórico)";
            f_input_delete(in); f_session_delete(sess); return "";
        }
        f_input_delete(in);
        // ---- decode com STREAMING REAL: callback token a token ----
        // O callback roda em thread da lib; empurra os pedaços num buffer
        // protegido e a thread do generate repassa ao on_delta (que faz SSE).
        struct Ctx {
            std::string out;
            std::mutex m;
            std::condition_variable cv;
            bool done = false;
            std::string error;
            bool abort = false;    // on_delta pediu parar (cliente caiu)
        } ctx;
        // o callback precisa dos ponteiros dlsym da instância — a engine é
        // singleton no axiond, então o lambda captura via global do turno
        g_cb_engine = this;
        auto cb = [](void* ud, const LiteRtLmStreamChunk* chunk) -> void {
            LiteRtEngine* self = g_cb_engine;
            Ctx* c = static_cast<Ctx*>(ud);
            std::lock_guard<std::mutex> lk(c->m);
            if (chunk) {
                if (self->f_chunk_get_error) {
                    const char* emsg = nullptr;
                    if (self->f_chunk_get_error(chunk, &emsg) == kLiteRtLmStatusOk && emsg) c->error = emsg;
                }
                if (c->error.empty() && self->f_chunk_get_text) {
                    const char* txt = self->f_chunk_get_text(chunk);
                    if (txt) c->out += txt;
                }
                if (self->f_chunk_is_final && self->f_chunk_is_final(chunk)) c->done = true;
            } else {
                c->done = true;   // chunk nulo = fim do stream (defensivo)
            }
            c->cv.notify_all();
        };
        if (f_session_run_decode_async(sess, cb, &ctx) != kLiteRtLmStatusOk) {
            if (err) *err = "LiteRT: run_decode_async falhou";
            g_cb_engine = nullptr;
            f_session_delete(sess); return "";
        }
        // drena o stream: espera chunks; repassa ao on_delta quando houver
        size_t sent = 0;
        bool client_gone = false;
        while (true) {
            std::unique_lock<std::mutex> lk(ctx.m);
            ctx.cv.wait_for(lk, std::chrono::milliseconds(120), [&]{ return ctx.done || g_turn_stop.load() || !ctx.error.empty(); });
            bool stop_now = g_turn_stop.load();
            if (!ctx.error.empty() || ctx.done || stop_now) {
                // repassa o que falta e encerra
                if (sent < ctx.out.size()) {
                    std::string piece = ctx.out.substr(sent);
                    if (on_delta) { if (!on_delta(piece)) client_gone = true; }
                    sent = ctx.out.size();
                }
                break;
            }
            if (ctx.out.size() > sent) {
                // envia pedaços "fechados" (deixa o último pedaço parcial segurado
                // até o próximo ciclo — evita cortar UTF-8 no meio)
                size_t safe = ctx.out.size();
                while (safe > sent && (unsigned char)ctx.out[safe - 1] >= 0x80 && safe > sent + 4) safe--;
                if (safe > sent) {
                    std::string piece = ctx.out.substr(sent, safe - sent);
                    bool keep = true;
                    if (on_delta) keep = on_delta(piece);
                    sent = safe;
                    if (!keep) { ctx.abort = true; client_gone = true; break; }
                }
            }
            if (!stop_now && !ctx.done) continue;
        }
        if (ctx.abort || g_turn_stop.load() || client_gone) {
            if (f_session_cancel) f_session_cancel(sess);   // invalida a sessão (ok: 1 por turno)
        }
        g_cb_engine = nullptr;
        f_session_delete(sess);
        emitted = ctx.out;
        double dt = now_ts() - t0;
        last_stats_ = json{{"in", (int)(prompt.size() / 4)}, {"out", (int)(emitted.size() / 4)},
                           {"s", std::round(dt * 10) / 10},
                           {"tok_s", dt <= 0 ? 0.0 : std::round((emitted.size() / 4.0 / dt) * 10) / 10}};
        if (!ctx.error.empty()) { if (err) *err = "LiteRT: " + ctx.error; }
        return emitted;
    }

    json stats() const { return last_stats_; }
    ~LiteRtEngine() {
        if (eng_ && f_engine_delete) f_engine_delete(eng_);
        if (lib_) dlclose(lib_);
    }
};
LiteRtEngine* LiteRtEngine::g_cb_engine = nullptr;
#endif // AXION_LITERT_DYNAMIC (só a classe LiteRT; Llama/AxionEngine ficam SEMPRE
       // no binário — bug v1.2/v1.3: o #endif engolia o AX_ENGINE e o build
       // com -DAXION_LITERT_DYNAMIC=0 nem linkava)

// ------------------------------------------------ engine dispatcher por extensão
// .gguf → LlamaEngine · .litertlm/.task → LiteRtEngine (dlopen; ausência =
// erro claro com o comando certo). A UI pergunta /api/health o motor no ar.
#if AXION_LITERT_DYNAMIC
static LiteRtEngine LRT_ENGINE;
#endif
static LlamaEngine LLAMA_ENGINE;
struct AxionEngine {
    bool is_litert_ = false;

    bool init(const std::string& model, int threads, int ctx, int ngpu) {
        bool want_litert = model.size() > 8
            && (model.compare(model.size() - 8, 8, ".litertlm") == 0
                || model.compare(model.size() - 5, 5, ".task") == 0);
#if AXION_LITERT_DYNAMIC
        if (want_litert) {
            if (LRT_ENGINE.init(model, threads, ctx, /*want_gpu=*/true)) { is_litert_ = true; return true; }
            std::cerr << "AXION ERRO: LiteRT indisponível (" << LRT_ENGINE.last_error()
                      << ") — modelo .litertlm/.task precisa do runtime LiteRT-LM.\n"
                         "  Rode: bash scripts/fetch_litertlm.sh (ou use um modelo .gguf)\n";
            return false;
        }
#else
        (void)want_litert;
#endif
        is_litert_ = false;
        return LLAMA_ENGINE.init(model, threads, ctx, ngpu);
    }

    std::string generate(const std::string& prompt, const GenParams& p,
                         const std::function<bool(const std::string&)>& on_delta,
                         std::string* err = nullptr,
                         const std::string& keep_prefix = "") {
#if AXION_LITERT_DYNAMIC
        if (is_litert_) return LRT_ENGINE.generate(prompt, p, on_delta, err, keep_prefix);
#endif
        return LLAMA_ENGINE.generate(prompt, p, on_delta, err, keep_prefix);
    }

    json stats() {
#if AXION_LITERT_DYNAMIC
        if (is_litert_) return LRT_ENGINE.stats();
#endif
        return LLAMA_ENGINE.stats();
    }

    // template do chat. No modo LiteRT os modelos .litertlm são Gemma (o
    // template vive no próprio arquivo) — a API C aplica o template sozinha
    // quando recebe o texto cru do turno, então montamos o formato Gemma
    // <start_of_turn>role ... <end_of_turn> na mão (documentado no model card).
    std::string apply_chat_template(const json& msgs, bool add_assistant) {
#if AXION_LITERT_DYNAMIC
        if (is_litert_) {
            std::string t;
            std::string pending_sys;   // system vira prefixo do próximo user (Gemma não tem system)
            for (const auto& m : msgs) {
                std::string role = m.value("role", "user");
                std::string content = m.value("content", "");
                if (role == "system") { pending_sys += content + "\n\n"; continue; }
                std::string r = (role == "assistant") ? "model" : "user";
                t += "<start_of_turn>" + r + "\n";
                if (r == "user" && !pending_sys.empty()) { t += pending_sys; pending_sys.clear(); }
                t += content + "<end_of_turn>\n";
            }
            if (add_assistant) t += "<start_of_turn>model\n";
            return t;
        }
#endif
        return LLAMA_ENGINE.apply_chat_template(msgs, add_assistant);
    }

    const char* name() const { return is_litert_ ? "litert" : "llama.cpp"; }
};
static AxionEngine AX_ENGINE;

// ------------------------------------------------------------------ acesso (username + password)
// Login por usuário e senha, cadastro pela CLI: axiond --add-user NOME.
// users.json guarda SÓ salt+hash (PBKDF2-HMAC-SHA256, 15k iterações). O site
// manda user/pass UMA vez em POST /api/login e recebe um token de sessão
// (30 dias, persistido em auth_tokens.json 0600) que circula nos MESMOS
// canais de antes: Authorization: Bearer, X-API-Key, ?key= ou {"key":...}.

namespace mini_sha256 {
    inline uint32_t ror(uint32_t x, int n) { return (x >> n) | (x << (32 - n)); }
    struct Ctx {
        uint32_t h[8];
        uint64_t len = 0;
        unsigned char buf[64];
        size_t fill = 0;
    };
    inline void compress(Ctx& c, const unsigned char* p) {
        static const uint32_t K[64] = {
            0x428a2f98u,0x71374491u,0xb5c0fbcfu,0xe9b5dba5u,0x3956c25bu,0x59f111f1u,0x923f82a4u,0xab1c5ed5u,
            0xd807aa98u,0x12835b01u,0x243185beu,0x550c7dc3u,0x72be5d74u,0x80deb1feu,0x9bdc06a7u,0xc19bf174u,
            0xe49b69c1u,0xefbe4786u,0x0fc19dc6u,0x240ca1ccu,0x2de92c6fu,0x4a7484aau,0x5cb0a9dcu,0x76f988dau,
            0x983e5152u,0xa831c66du,0xb00327c8u,0xbf597fc7u,0xc6e00bf3u,0xd5a79147u,0x06ca6351u,0x14292967u,
            0x27b70a85u,0x2e1b2138u,0x4d2c6dfcu,0x53380d13u,0x650a7354u,0x766a0abbu,0x81c2c92eu,0x92722c85u,
            0xa2bfe8a1u,0xa81a664bu,0xc24b8b70u,0xc76c51a3u,0xd192e819u,0xd6990624u,0xf40e3585u,0x106aa070u,
            0x19a4c116u,0x1e376c08u,0x2748774cu,0x34b0bcb5u,0x391c0cb3u,0x4ed8aa4au,0x5b9cca4fu,0x682e6ff3u,
            0x748f82eeu,0x78a5636fu,0x84c87814u,0x8cc70208u,0x90befffau,0xa4506cebu,0xbef9a3f7u,0xc67178f2u};
        uint32_t w[64];
        for (int i = 0; i < 16; i++)
            w[i] = (uint32_t(p[i*4]) << 24) | (uint32_t(p[i*4+1]) << 16) | (uint32_t(p[i*4+2]) << 8) | uint32_t(p[i*4+3]);
        for (int i = 16; i < 64; i++) {
            uint32_t s0 = ror(w[i-15], 7) ^ ror(w[i-15], 18) ^ (w[i-15] >> 3);
            uint32_t s1 = ror(w[i-2], 17) ^ ror(w[i-2], 19) ^ (w[i-2] >> 10);
            w[i] = w[i-16] + s0 + w[i-7] + s1;
        }
        uint32_t a = c.h[0], b = c.h[1], cc = c.h[2], d = c.h[3];
        uint32_t e = c.h[4], f = c.h[5], g = c.h[6], hh = c.h[7];
        for (int i = 0; i < 64; i++) {
            uint32_t S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
            uint32_t ch = (e & f) ^ ((~e) & g);
            uint32_t t1 = hh + S1 + ch + K[i] + w[i];
            uint32_t S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
            uint32_t mj = (a & b) ^ (a & cc) ^ (b & cc);
            uint32_t t2 = S0 + mj;
            hh = g; g = f; f = e; e = d + t1; d = cc; cc = b; b = a; a = t1 + t2;
        }
        c.h[0] += a; c.h[1] += b; c.h[2] += cc; c.h[3] += d;
        c.h[4] += e; c.h[5] += f; c.h[6] += g; c.h[7] += hh;
    }
    inline void init(Ctx& c) {
        static const uint32_t H0[8] = {0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
                                       0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};
        for (int i = 0; i < 8; i++) c.h[i] = H0[i];
        c.len = 0; c.fill = 0;
    }
    inline void update(Ctx& c, const char* p, size_t n) {
        c.len += n;
        while (n) {
            size_t take = std::min(n, size_t(64) - c.fill);
            std::memcpy(c.buf + c.fill, p, take);
            c.fill += take; p += take; n -= take;
            if (c.fill == 64) { compress(c, c.buf); c.fill = 0; }
        }
    }
    inline std::string raw(const std::string& d) {
        Ctx c; init(c);
        update(c, d.data(), d.size());
        uint64_t bits = c.len * 8;
        static const unsigned char one = 0x80, zero = 0;
        update(c, (const char*)&one, 1);
        while (c.fill != 56) update(c, (const char*)&zero, 1);
        unsigned char lenb[8];
        for (int i = 0; i < 8; i++) lenb[i] = (unsigned char)(bits >> (56 - 8*i));
        update(c, (const char*)lenb, 8);
        std::string out(32, '\0');
        for (int i = 0; i < 8; i++) {
            out[i*4]   = (char)(c.h[i] >> 24); out[i*4+1] = (char)(c.h[i] >> 16);
            out[i*4+2] = (char)(c.h[i] >> 8);  out[i*4+3] = (char)c.h[i];
        }
        return out;
    }
}

static std::string raw_hex(const std::string& raw) {
    static const char* H = "0123456789abcdef";
    std::string out; out.reserve(raw.size() * 2);
    for (unsigned char c : raw) { out.push_back(H[c >> 4]); out.push_back(H[c & 15]); }
    return out;
}

static std::string from_hex(const std::string& h) {
    auto nib = [](char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    if (h.size() % 2) return "";
    std::string out; out.reserve(h.size() / 2);
    for (size_t i = 0; i < h.size(); i += 2) {
        int a = nib(h[i]), b = nib(h[i+1]);
        if (a < 0 || b < 0) return "";
        out.push_back((char)((a << 4) | b));
    }
    return out;
}

static std::string rand_hex(int nbytes) {
    static const char* H = "0123456789abcdef";
    unsigned char b[64];
    if (nbytes > 0 && nbytes <= 64) {
        FILE* f = ::fopen("/dev/urandom", "rb");
        if (f) {
            size_t got = ::fread(b, 1, (size_t)nbytes, f);
            ::fclose(f);
            if (got == (size_t)nbytes) {
                std::string out; out.reserve(nbytes * 2);
                for (int i = 0; i < nbytes; i++) { out.push_back(H[b[i] >> 4]); out.push_back(H[b[i] & 15]); }
                return out;
            }
        }
    }
    std::string out;                       // fallback improvável de usar
    long seed = ::time(nullptr) ^ (::rand() << 16);
    for (int i = 0; i < nbytes * 2; i++) out.push_back(H[(seed >> (i % 13)) & 15]);
    return out;
}

static std::string iso_now() {
    std::time_t t = std::time(nullptr);
    std::tm tm{};
#ifdef _WIN32
    localtime_s(&tm, &t);          // MSVC/MinGW: args invertidos do localtime_r
#else
    ::localtime_r(&t, &tm);
#endif
    char buf[32];
    std::strftime(buf, sizeof buf, "%Y-%m-%d %H:%M", &tm);
    return buf;
}

static std::string hmac_sha256(const std::string& key, const std::string& msg) {
    std::string k = key;
    if (k.size() > 64) k = mini_sha256::raw(k);
    k.resize(64, '\0');
    std::string ip(64, '\x36'), op(64, '\x5c');
    for (int i = 0; i < 64; i++) { ip[i] ^= k[i]; op[i] ^= k[i]; }
    return mini_sha256::raw(op + mini_sha256::raw(ip + msg));
}

// PBKDF2 (RFC 2898), um bloco de 32 bytes — hash de senha (não precisa mais)
static const int PBKDF2_ITERS = 15000;
static std::string pbkdf2_sha256(const std::string& pass, const std::string& salt_raw, int iters) {
    std::string u = hmac_sha256(pass, salt_raw + std::string("\x00\x00\x00\x01", 4));
    std::string acc = u;
    for (int i = 1; i < iters; i++) {
        u = hmac_sha256(pass, u);
        for (int j = 0; j < 32; j++) acc[j] ^= u[j];
    }
    return acc;
}

static bool str_eq_ct(const std::string& a, const std::string& b) {
    if (a.size() != b.size()) return false;
    unsigned char d = 0;
    for (size_t i = 0; i < a.size(); i++) d |= (unsigned char)a[i] ^ (unsigned char)b[i];
    return d == 0;
}

struct UserEntry { std::string name, salt, hash, created; bool admin = false; int limit_s = 10; };

class Users {
public:
    Users(std::string path) : path_(std::move(path)) { load(); }
    void load() {
        std::lock_guard<std::mutex> lk(m_);
        load_locked();
    }
    // v0.15: o --add-user roda num OUTRO processo (COLD.sh) — o servidor em rodagem
    // recarrega o users.json quando ele muda no disco (antes precisava reiniciar).
    // mtime em NANOSEGUNDOS: com segundos, usuário criado no mesmo segundo do último
    // reload não era visto (race real — login falhava "senha errada")
    static long long mtime_ns_of(const std::string& p) {
        struct stat st{};
        if (::stat(p.c_str(), &st) != 0) return 0;
#ifdef _WIN32
        // MSVC não tem st_mtim: st_mtime (segundos) basta pro freshness check
        return (long long)st.st_mtime * 1000000000LL;
#else
        return (long long)st.st_mtim.tv_sec * 1000000000LL + st.st_mtim.tv_nsec;
#endif
    }
    void ensure_fresh() {
        long long mt = mtime_ns_of(path_);
        std::lock_guard<std::mutex> lk(m_);
        if (mt != mtime_) load_locked();
    }
    // save: chamado com m_ JÁ travado (set/del pegam o lock)
    void save() {
        json j; j["users"] = json::array();
        for (auto& e : entries_)
            j["users"].push_back(json{{"name",e.name},{"salt",e.salt},{"hash",e.hash},
                                      {"created",e.created},{"admin",e.admin},{"limit_s",e.limit_s}});
        file_spit(path_, j.dump(1));
        ax_chmod(path_.c_str(), 0600);
    }
    size_t count() { ensure_fresh(); std::lock_guard<std::mutex> lk(m_); return entries_.size(); }
    bool has(const std::string& name) {
        ensure_fresh();
        std::lock_guard<std::mutex> lk(m_);
        for (auto& e : entries_) if (e.name == name) return true;
        return false;
    }
    // add=true cria usuário novo; add=false troca a senha (--passwd)
    bool set(const std::string& name, const std::string& pass, bool add, std::string* err) {
        std::lock_guard<std::mutex> lk(m_);
        if (name.size() < 2 || name.size() > 32) { if (err) *err = "nome precisa de 2 a 32 caracteres"; return false; }
        if (pass.size() < 4) { if (err) *err = "senha muito curta (mínimo 4 caracteres)"; return false; }
        for (auto& e : entries_)
            if (e.name == name) {
                if (add) { if (err) *err = "usuário '" + name + "' já existe — troque a senha com --passwd"; return false; }
                e.salt = rand_hex(16);
                e.hash = raw_hex(pbkdf2_sha256(pass, from_hex(e.salt), PBKDF2_ITERS));
                save();
                return true;
            }
        if (!add) { if (err) *err = "usuário '" + name + "' não existe"; return false; }
        UserEntry u;
        u.name = name; u.salt = rand_hex(16);
        u.hash = raw_hex(pbkdf2_sha256(pass, from_hex(u.salt), PBKDF2_ITERS));
        u.created = iso_now();
        u.admin = true; u.limit_s = CFG.limit_s;
        entries_.push_back(u);
        save();
        return true;
    }
    bool del(const std::string& name, std::string* err) {
        std::lock_guard<std::mutex> lk(m_);
        for (size_t i = 0; i < entries_.size(); i++)
            if (entries_[i].name == name) {
                entries_.erase(entries_.begin() + i);
                save();
                return true;
            }
        if (err) *err = "usuário '" + name + "' não existe";
        return false;
    }
    bool verify(const std::string& name, const std::string& pass, UserEntry* out) {
        ensure_fresh();
        std::lock_guard<std::mutex> lk(m_);
        for (auto& e : entries_)
            if (e.name == name) {
                if (!str_eq_ct(e.hash, raw_hex(pbkdf2_sha256(pass, from_hex(e.salt), PBKDF2_ITERS)))) return false;
                if (out) *out = e;
                return true;
            }
        return false;
    }
    std::vector<UserEntry> list() {
        ensure_fresh();
        std::lock_guard<std::mutex> lk(m_);
        return entries_;
    }
    std::vector<UserEntry> entries_;
    std::string path_;
    long long mtime_ = 0;
private:
    void load_locked() {
        entries_.clear();
        mtime_ = mtime_ns_of(path_);
        std::string raw = file_slurp(path_);
        if (raw.empty()) return;
        try {
            json j = json::parse(raw);
            for (auto& e : j.value("users", json::array()))
                entries_.push_back({e.value("name",""), e.value("salt",""), e.value("hash",""),
                                    e.value("created",""), e.value("admin",false),
                                    e.value("limit_s", CFG.limit_s)});
        } catch (...) {}
    }
    std::mutex m_;
};

static Users* USERS = nullptr;

// tokens de sessão (30 dias) — emitidos no /api/login, revogáveis no /api/logout
class Auth {
public:
    Auth(std::string path) : path_(std::move(path)) { load(); }
    static const long TTL_S = 30L * 86400L;
    std::string issue(const UserEntry& u) {
        std::string tok = "axt_" + rand_hex(32);
        std::lock_guard<std::mutex> lk(m_);
        toks_[tok] = {u.name, now_ts() + (double)TTL_S, 0.0, u.limit_s};
        save();
        return tok;
    }
    // status: ok | unknown | limited (who = usuário dono do token).
    // v0.15: SEM usuários cadastrados a API fica aberta MESMO com o servidor rodando —
    // o usuário criado depois (COLD.sh --add-user) passa a valer na hora (active() é
    // dinâmico; antes enabled_ congelava no boot e era preciso reiniciar o axiond)
    std::string check(const std::string& tok, bool consume, std::string* who, int* retry_after) {
        if (!enabled_ || !USERS || USERS->count() == 0) return "ok";
        if (tok.empty()) return "unknown";
        std::lock_guard<std::mutex> lk(m_);
        auto it = toks_.find(tok);
        if (it == toks_.end()) return "unknown";
        if (now_ts() > it->second.exp) { toks_.erase(it); save(); return "unknown"; }
        if (who) *who = it->second.user;
        if (!USERS || !USERS->has(it->second.user)) {   // usuário apagado revoga as sessões dele
            toks_.erase(it); save();
            return "unknown";
        }
        double wait = it->second.limit_s - (now_ts() - it->second.last);
        if (wait > 0 && consume) { if (retry_after) *retry_after = (int)wait + 1; return "limited"; }
        if (consume) it->second.last = now_ts();
        return "ok";
    }
    bool revoke(const std::string& tok) {
        std::lock_guard<std::mutex> lk(m_);
        if (toks_.erase(tok)) { save(); return true; }
        return false;
    }
    int revoke_user(const std::string& name) {
        std::lock_guard<std::mutex> lk(m_);
        int n = 0;
        for (auto it = toks_.begin(); it != toks_.end();)
            if (it->second.user == name) { it = toks_.erase(it); n++; } else ++it;
        if (n) save();
        return n;
    }
    json me(const std::string& tok) {
        std::string who;
        int r;
        if (check(tok, false, &who, &r) != "ok" || who.empty()) return nullptr;
        bool admin = false;
        if (USERS)
            for (auto& e : USERS->list())
                if (e.name == who) admin = e.admin;
        return json{{"name", who}, {"admin", admin}};
    }
    bool enabled_ = true;
    // v0.15: auth ATIVO = interruptor ligado E ≥1 usuário no users.json (fresco —
    // o COLD.sh --add-user com o servidor no ar já passa a pedir login na hora)
    bool active() { return enabled_ && USERS && USERS->count() > 0; }
    std::string path_;
private:
    struct Tok { std::string user; double exp; double last; int limit_s; };
    std::map<std::string, Tok> toks_;
    std::mutex m_;
    // save: chamado com m_ JÁ travado
    void save() {
        json j = json::array();
        for (auto& kv : toks_)
            j.push_back(json{{"token", kv.first}, {"user", kv.second.user}, {"exp", kv.second.exp}});
        file_spit(path_, j.dump(1));
        ax_chmod(path_.c_str(), 0600);
    }
    void load() {
        std::string raw = file_slurp(path_);
        if (raw.empty()) return;
        try {
            for (auto& e : json::parse(raw))
                toks_[e.value("token","")] = {e.value("user",""), e.value("exp",0.0), 0.0, CFG.limit_s};
        } catch (...) {}
    }
};

static Auth* AUTH = nullptr;

// ------------------------------------------------------------------ comandos perigosos (mesma lista do Python)
static const std::pair<std::regex, const char*> DANGER[] = {
    {std::regex(R"(rm\s(-{1,2}\w[\w-]*\s+)*(/|~|\$HOME)(\s|$))"), "rm em caminho absoluto/home"},
    {std::regex(R"((^|\s)(sudo|su)\s)"), "escalada de privilegio (Termux nao tem root)"},
    {std::regex(R"(\b(mkfs|mkswap|shred|wipefs|fdisk|parted)\b)"), "destruicao de disco/particao"},
    {std::regex(R"(\bdd\b[^|;&]*\bof=/dev/)"), "gravacao bruta em dispositivo"},
    {std::regex(R"(>\s*/dev/(sd[a-z]|mmcblk|nvme|disk))"), "redirecionamento para dispositivo"},
    {std::regex(R"(:\(\)\s*\{.*\};&?\s*:)"), "fork bomb"},
    {std::regex(R"(\b(shutdown|reboot|halt|poweroff)\b)"), "desligar a maquina"},
    {std::regex(R"(\bkill\s+-9\s+-1\b|\bkillall\b)"), "matar todos os processos"},
    {std::regex(R"(\b(curl|wget)\b[^|]*\|\s*(ba)?sh\b)"), "script remoto direto no shell"},
};

// ------------------------------------------------------------------ sessões
struct Session {
    std::string id, title = "Nova conversa", cwd, mode = "chat";
    double created = 0, updated = 0;
    json messages = json::array();
    json pending = nullptr;         // aprovação de comando
    int compact_at = -1;            // nº de mensagens quando compactou por último (-1 = nunca)
    size_t budget_hint = size_t(1) << 30;   // orçamento de história do turno (chars; recalculado a cada chat)
    std::vector<std::string> last_cmds;
};

// mensagens de harness (não são fala do usuário) — filtradas na UI e na extração de memória
static bool is_harness_msg(const std::string& content) {
    return starts_with(content, "[SAÍDA DO TERMINAL") ||
           starts_with(content, "[SKILL CARREGADO") ||
           starts_with(content, "[RESUMO DA CONVERSA") ||
           starts_with(content, "[RESULTADO DA BUSCA WEB");
}

// v1.0.2 — GUARDA DE PAPEL: a resposta do modelo nunca pode parecer fala do usuário.
// O que é removido do texto do ASSISTENTE (nunca do histórico):
//  · rótulos de papel que o modelo imitou no começo ("user:", "usuário:", "assistant:");
//  · blocos de harness que o modelo copiou em vez de interpretar ([SAÍDA DO TERMINAL…],
//    <terminal-output>, <skill_content>, <summary>, [FIM DA SAÍDA]).
// É a última linha de defesa depois do prompt (axion.md) e do lembrete final —
// o OpenCode chama isso de separar "harness input" de "user speech": o modelo
// recebe blocos marcados e é instruído a NUNCA reproduzi-los; aqui garantimos.
static std::string sanitize_assistant(std::string s) {
    // atenção: acentos entram como bytes UTF-8 explícitos (raw string + classe
    // de caracteres não casa multibyte corretamente no std::regex)
    static const std::regex label(
        "^[ \t]*(user|usu\xc3\xa1rio|usu\xc3\xa1ria|human|assistant|assistente|system|sistema)[ \t]*:[ \t]*",
        std::regex::icase);
    s = std::regex_replace(s, label, "");
    static const std::regex harness_line(
        "\\[(SA\xc3\x8d" "DA DO TERMINAL|SKILL CARREGADO|RESUMO DA CONVERSA|"
        "RESULTADO DA BUSCA WEB|FIM DA SA\xc3\x8d" "DA)[^\\n]*\\]",
        std::regex::icase);
    s = std::regex_replace(s, harness_line, "");
    for (const char* tag : {"<terminal-output>", "</terminal-output>", "<skill_content>",
                            "</skill_content>", "<summary>", "</summary>", "<mcp_servers>",
                            "</mcp_servers>"}) {
        s = replace_all(s, tag, "");
    }
    return trim(s);
}

class Sessions {
public:
    explicit Sessions(std::string dir) : dir_(std::move(dir)) {
        ax_mkdir(dir_.c_str(), 0755);
        for (const auto& fn : list_dir(dir_, ".json")) {
            std::string raw = file_slurp(dir_ + "/" + fn);
            try {
                json j = json::parse(raw);
                Session s;
                s.id = j.value("id","");
                if (s.id.empty()) continue;
                s.title = j.value("title","Nova conversa");
                s.cwd = j.value("cwd","");
                s.mode = j.value("mode","chat");
                s.created = j.value("created",0.0);
                s.updated = j.value("updated",0.0);
                s.messages = j.value("messages", json::array());
                s.compact_at = j.value("compact_at", -1);
                if (j.contains("pending") && !j["pending"].is_null()) s.pending = j["pending"];
                if (j.contains("last_cmds")) for (auto& c : j["last_cmds"]) s.last_cmds.push_back(c.get<std::string>());
                data_[s.id] = s;
            } catch (...) {}
        }
    }
    Session* get(const std::string& id) {
        std::lock_guard<std::mutex> lk(m_);
        auto it = data_.find(id);
        return it == data_.end() ? nullptr : &it->second;
    }
    Session* create(const std::string& cwd) {
        Session s;
        s.id = gen_id(12);
        s.cwd = cwd;
        s.created = s.updated = now_ts();
        std::lock_guard<std::mutex> lk(m_);
        data_[s.id] = s;
        save_locked(data_[s.id]);
        return &data_[s.id];
    }
    void save(Session& s) {
        s.updated = now_ts();
        std::lock_guard<std::mutex> lk(m_);
        save_locked(s);
    }
    void del(const std::string& id) {
        std::lock_guard<std::mutex> lk(m_);
        data_.erase(id);
        ::remove((dir_ + "/" + id + ".json").c_str());
    }
    json list() {
        std::lock_guard<std::mutex> lk(m_);
        std::vector<Session*> v;
        for (auto& kv : data_) v.push_back(&kv.second);
        std::sort(v.begin(), v.end(), [](Session* a, Session* b){ return a->updated > b->updated; });
        json out = json::array();
        for (auto* s : v)
            out.push_back(json{{"id", s->id}, {"title", s->title}, {"updated", s->updated},
                               {"mode", s->mode}, {"n", s->messages.size()}});
        return out;
    }
private:
    static std::vector<std::string> list_dir(const std::string& d, const std::string& ext) {
        std::vector<std::string> out;
        for (auto& n : ax_listdir(d))
            if (ends_with(n, ext)) out.push_back(n);
        return out;
    }
    void save_locked(Session& s) {
        json j{{"id", s.id}, {"title", s.title}, {"cwd", s.cwd}, {"mode", s.mode},
               {"created", s.created}, {"updated", s.updated}, {"messages", s.messages},
               {"pending", s.pending}, {"compact_at", s.compact_at}};
        j["last_cmds"] = s.last_cmds;
        file_spit(dir_ + "/" + s.id + ".json", j.dump());
    }
    std::string dir_;
    std::unordered_map<std::string, Session> data_;
    std::mutex m_;
};

// ------------------------------------------------------------------ memórias (SQLite + FTS5)
// "se eu falo uma coisa importante em um chat, e perguntar em outro, a IA lembra":
// depois de cada resposta, um 2º prompt pergunta ao modelo se a conversa gerou
// fato durável; se sim, guarda (id, text, ts). Na próxima pergunta, as memórias
// mais relevantes (match de termos + recência) entram no system prompt.
class Memories {
public:
    explicit Memories(const std::string& path) {
        int rc = sqlite3_open(path.c_str(), &db_);
        if (rc != SQLITE_OK) { db_ = nullptr; return; }
        sqlite3_busy_timeout(db_, 3000);
        exec("CREATE TABLE IF NOT EXISTS mem ("
             "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
             "  text TEXT NOT NULL,"
             "  ts REAL NOT NULL)");
        exec("CREATE VIRTUAL TABLE IF NOT EXISTS mem_fts USING fts5("
             "  text, content='mem', content_rowid='id', tokenize='unicode61')");
        exec("CREATE TRIGGER IF NOT EXISTS mem_ai AFTER INSERT ON mem BEGIN "
             "  INSERT INTO mem_fts(rowid, text) VALUES (new.id, new.text); END");
        exec("CREATE TRIGGER IF NOT EXISTS mem_ad AFTER DELETE ON mem BEGIN "
             "  INSERT INTO mem_fts(mem_fts, rowid, text) VALUES ('delete', old.id, old.text); END");
    }
    bool ok() const { return db_ != nullptr; }

    void add(const std::string& text) {
        if (!db_ || trim(text).size() < 8) return;
        // dedup: se já existe memória essencialmente igual, guarda a mais completa
        std::string low = to_lower(trim(text));
        sqlite3_stmt* st = nullptr;
        if (sqlite3_prepare_v2(db_, "SELECT id, text FROM mem", -1, &st, nullptr) == SQLITE_OK) {
            while (sqlite3_step(st) == SQLITE_ROW) {
                std::string old = to_lower(trim((const char*)sqlite3_column_text(st, 1)));
                long oid = sqlite3_column_int64(st, 0);
                if (old == low) { sqlite3_finalize(st); return; }          // idêntica
                if (low.find(old) != std::string::npos) {                   // nova contém a velha: troca
                    sqlite3_finalize(st);
                    sqlite3_stmt* del = nullptr;
                    sqlite3_prepare_v2(db_, "DELETE FROM mem WHERE id = ?", -1, &del, nullptr);
                    sqlite3_bind_int64(del, 1, oid);
                    sqlite3_step(del); sqlite3_finalize(del);
                    break;
                }
                if (old.find(low) != std::string::npos) { sqlite3_finalize(st); return; }  // velha já cobre
            }
            if (st) sqlite3_finalize(st);
        }
        sqlite3_stmt* ins = nullptr;
        sqlite3_prepare_v2(db_, "INSERT INTO mem (text, ts) VALUES (?, ?)", -1, &ins, nullptr);
        sqlite3_bind_text(ins, 1, text.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_double(ins, 2, now_ts());
        sqlite3_step(ins);
        sqlite3_finalize(ins);
    }

    // busca por termos (FTS5) com fallback LIKE p/ acento/unicode
    std::vector<std::pair<std::string, double>> search(const std::string& query, int k = 4) {
        std::vector<std::pair<std::string, double>> out;
        if (!db_ || query.size() < 3) return out;
        // termos entre aspas, OR
        std::string q;
        for (auto& t : split(query, ' ')) {
            std::string tt = trim(t);
            if (tt.size() < 3) continue;
            if (!q.empty()) q += " OR ";
            q += "\"" + replace_all(tt, "\"", " ") + "\"";
        }
        if (!q.empty()) {
            sqlite3_stmt* st = nullptr;
            std::string sql = "SELECT text, ts, rank FROM mem_fts WHERE mem_fts MATCH ? ORDER BY rank LIMIT ?";
            if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &st, nullptr) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, q.c_str(), -1, SQLITE_TRANSIENT);
                sqlite3_bind_int(st, 2, k);
                while (sqlite3_step(st) == SQLITE_ROW) {
                    const unsigned char* t = sqlite3_column_text(st, 0);
                    if (t) out.push_back({(const char*)t, sqlite3_column_double(st, 1)});
                }
                sqlite3_finalize(st);
            }
        }
        if (out.empty()) {
            // fallback: LIKE nas palavras (sem FTS, pega acentuação variada)
            sqlite3_stmt* st = nullptr;
            std::string like = "%" + trim(query).substr(0, 40) + "%";
            if (sqlite3_prepare_v2(db_, "SELECT text, ts FROM mem WHERE text LIKE ? ORDER BY ts DESC LIMIT ?",
                                   -1, &st, nullptr) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, like.c_str(), -1, SQLITE_TRANSIENT);
                sqlite3_bind_int(st, 2, k);
                while (sqlite3_step(st) == SQLITE_ROW) {
                    const unsigned char* t = sqlite3_column_text(st, 0);
                    if (t) out.push_back({(const char*)t, sqlite3_column_double(st, 1)});
                }
                sqlite3_finalize(st);
            }
        }
        return out;
    }

    json all(int limit = 200) {
        json out = json::array();
        if (!db_) return out;
        sqlite3_stmt* st = nullptr;
        if (sqlite3_prepare_v2(db_, "SELECT id, text, ts FROM mem ORDER BY id DESC LIMIT ?",
                               -1, &st, nullptr) == SQLITE_OK) {
            sqlite3_bind_int(st, 1, limit);
            while (sqlite3_step(st) == SQLITE_ROW)
                out.push_back(json{{"id", sqlite3_column_int64(st, 0)},
                                   {"text", (const char*)sqlite3_column_text(st, 1)},
                                   {"ts", sqlite3_column_double(st, 2)}});
            sqlite3_finalize(st);
        }
        return out;
    }

    bool del(long id) {
        if (!db_) return false;
        sqlite3_stmt* st = nullptr;
        sqlite3_prepare_v2(db_, "DELETE FROM mem WHERE id = ?", -1, &st, nullptr);
        sqlite3_bind_int64(st, 1, id);
        sqlite3_step(st);
        bool ok = sqlite3_changes(db_) > 0;
        sqlite3_finalize(st);
        return ok;
    }

private:
    void exec(const char* sql) {
        char* err = nullptr;
        sqlite3_exec(db_, sql, nullptr, nullptr, &err);
        if (err) sqlite3_free(err);
    }
    sqlite3* db_ = nullptr;
};

// ------------------------------------------------------------------ busca web (DuckDuckGo html)
// Sem API key: o html.duckduckgo.com/html/?q=... é público e estável. O r.jina.ai
// é o fallback de leitura (converte página em texto). Num A57 sem internet, a busca
// simplesmente não retorna nada e o Axion responde com o que sabe.
struct WebClient {
    // GET simples com timeout — retorna corpo ou ""
    static std::string get(const std::string& host, const std::string& path,
                           int timeout_s = 12, bool use_tls = true, int* code = nullptr) {
        std::string service = use_tls ? "https" : "http";
#ifdef _WIN32
        // _popen passa por cmd.exe: aspas duplas (a aspa simples é bash-ismo)
        std::string cmd = "curl -s -m " + std::to_string(timeout_s) +
                          " -A \"Mozilla/5.0 (X11; Linux x86_64) Axion/0.11\"" +
                          " -w \"\\n%{http_code}\" \"" + service + "://" + host + path + "\"";
#else
        std::string cmd = "curl -s -m " + std::to_string(timeout_s) +
                          " -A 'Mozilla/5.0 (X11; Linux x86_64) Axion/0.11'" +
                          " -w '\\n%{http_code}' '" + service + "://" + host + path + "'";
#endif
        // curl é a rede do axiond (presente em Termux/Linux/Win10+)
        std::string out = popen_read(cmd);
        size_t nl = out.rfind('\n');
        if (nl == std::string::npos) return "";
        int http = atoi(out.substr(nl + 1).c_str());
        if (code) *code = http;
        std::string body = out.substr(0, nl);
        return (http >= 200 && http < 300) ? body : "";
    }

    static std::string popen_read(const std::string& cmd) {
        std::string out;
#ifdef _WIN32
        // _popen do CRT (cmd.exe roda a linha — curl/where funcionam igual)
        FILE* p = ::_popen(cmd.c_str(), "r");
        if (!p) return "";
        char buf[8192];
        size_t n;
        while ((n = fread(buf, 1, sizeof buf, p)) > 0) out.append(buf, n);
        ::_pclose(p);
        return out;
#else
        FILE* p = ::popen(cmd.c_str(), "r");
        if (!p) return "";
        char buf[8192];
        size_t n;
        while ((n = fread(buf, 1, sizeof buf, p)) > 0) out.append(buf, n);
        int rc = ::pclose(p);
        (void)rc;
        return out;
#endif
    }

    // base64url decode (p/ desmontar o redirect do Bing: u=a1<b64>)
    static std::string b64url_decode(const std::string& in) {
        static const std::string B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        std::string out;
        std::vector<int> vals;
        for (char c : in) {
            size_t p = B.find(c);
            if (p == std::string::npos) continue;
            vals.push_back((int)p);
        }
        int bitbuf = 0, bits = 0;
        for (int v : vals) {
            bitbuf = (bitbuf << 6) | v;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out += (char)((bitbuf >> bits) & 0xFF);
            }
        }
        return out;
    }

    // Bing HTML (sem chave, sem bloqueio p/ curl) + Wikipedia de reforço
    static json search(const std::string& query, int k = 4) {
        json results = json::array();
        // ---- Bing ----
        std::string html = get("www.bing.com", "/search?q=" + url_encode(query) + "&setlang=pt", 15);
        if (!html.empty()) {
            std::regex re_li(R"RE(<li class="b_algo".*?</li>)RE", std::regex::multiline);
            std::regex re_a(R"RE(<h2[^>]*><a[^>]*href="([^"]+)"[^>]*>(.*?)</a></h2>)RE", std::regex::multiline);
            std::regex re_p(R"RE(<p class="b_lineclamp[^"]*"[^>]*>(.*?)</p>)RE", std::regex::multiline);
            for (std::sregex_iterator it(html.begin(), html.end(), re_li), end; it != end && (int)results.size() < k; ++it) {
                std::string block = it->str();
                std::smatch ma, mp;
                if (!std::regex_search(block, ma, re_a)) continue;
                std::string url = ma.str(1), title = strip_tags(ma.str(2));
                // redirect bing.com/ck/a?...&u=a1BASE64 → URL real
                // (o html vem com &amp; — unescape antes do match)
                url = replace_all(url, "&amp;", "&");
                std::smatch mu;
                if (std::regex_search(url, mu, std::regex(R"([?&]u=a1([A-Za-z0-9_-]+))"))) {
                    std::string dec = b64url_decode(mu.str(1));
                    if (starts_with(dec, "http")) url = dec;
                }
                std::string snip;
                if (std::regex_search(block, mp, re_p)) snip = strip_tags(mp.str(1));
                if (!title.empty() && starts_with(url, "http"))
                    results.push_back(json{{"title", title.substr(0, 140)},
                                           {"url", url},
                                           {"snippet", snip.substr(0, 280)}});
            }
        }
        // ---- Wikipedia pt+en (reforo; sempre aberta, sem bot-check) ----
        for (const char* host : {"pt.wikipedia.org", "en.wikipedia.org"}) {
            if ((int)results.size() >= k) break;
            std::string wiki = get(host,
                "/w/api.php?action=query&list=search&srlimit=" + std::to_string(k) +
                "&format=json&srsearch=" + url_encode(query), 12);
            if (wiki.empty()) continue;
            try {
                json j = json::parse(wiki);
                for (auto& r : j["query"]["search"]) {
                    if ((int)results.size() >= k) break;
                    std::string snip = strip_tags(r.value("snippet", ""));
                    results.push_back(json{{"title", r.value("title","")},
                                           {"url", std::string("https://") + host + "/wiki/" +
                                                   url_encode(replace_all(r.value("title",""), " ", "_"))},
                                           {"snippet", snip.substr(0, 280)}});
                }
            } catch (...) {}
        }
        return results;
    }

    static std::string strip_tags(std::string s) {
        s = std::regex_replace(s, std::regex(R"(<[^>]+>)"), "");
        s = replace_all(s, "&amp;", "&"); s = replace_all(s, "&lt;", "<");
        s = replace_all(s, "&gt;", ">"); s = replace_all(s, "&quot;", "\"");
        s = replace_all(s, "&#x27;", "'"); s = replace_all(s, "&#39;", "'");
        s = std::regex_replace(s, std::regex(R"(\s+)"), " ");
        return trim(s);
    }
};

// ------------------------------------------------------------------ PTY (aba /term — bash de verdade)
struct Pty {
    int fd = -1;            // POSIX: master do forkpty · Windows: registro do ConPTY
    int pid = -1;           // POSIX: pid · Windows: fd dono do HANDLE (ax_proc_alive)
    std::string id;
};

class TermHub {
    // Cada aba conectada cria UM bash persistente num PTY. O front (xterm.js)
    // manda bytes em /api/term/ws?id=...&key=... — aqui vira write() no PTY.
    // A leitura roda em thread e faz broadcast p/ todos os sockets da sessão.
public:
    struct Client { int sock; std::string sid; };
    std::unordered_map<std::string, Pty> ptys_;

    Pty spawn(const std::string& cwd) {
        Pty p;
        p.id = gen_id(10);
#ifdef _WIN32
        // ConPTY + powershell: o "forkpty+bash" do Windows. Sem ConPTY (Win10
        // 1809-) o /term devolve erro amigável — tudo o resto do Axion segue.
        std::string sh = CFG.shell;
        std::string cmdline = "\"" + sh + "\" -NoLogo -NoExit -Command "
            "\"prompt 'axion:$PWD$ '; [Console]::OutputEncoding=[Text.Encoding]::UTF8\"";
        int fd = ax_conpty_spawn(cmdline, cwd, 110, 32);
        if (fd < 0) return p;
        p.fd = fd;
        p.pid = fd;      // o "pid" do Windows é o fd dono do HANDLE do processo
#else
        int master = -1;
        struct winsize ws{}; ws.ws_col = 110; ws.ws_row = 32;
        pid_t pid = ::forkpty(&master, nullptr, nullptr, &ws);
        if (pid < 0) return p;
        if (pid == 0) {
            // filho: bash de verdade, login shell, no cwd
            if (!cwd.empty() && ::chdir(cwd.c_str()) != 0) { /* ignora */ }
            const char* sh = CFG.shell.c_str();
            ::setenv("TERM", "xterm-256color", 1);
            ::setenv("PS1", "\\[\\e[38;5;75m\\]axion\\[\\e[0m\\]:\\[\\e[38;5;220m\\]\\w\\[\\e[0m\\]$ ", 1);
            ::execl(sh, sh, "-i", (char*)nullptr);
            ::_exit(127);   // execl falhou
        }
        ::fcntl(master, F_SETFL, O_NONBLOCK);
        p.fd = master;
        p.pid = pid;
#endif
        ptys_[p.id] = p;
        return p;
    }

    // reader thread: joga saída do PTY em todos os clientes SSE do terminal
    void reader_loop(const std::string& pty_id) {
        auto it = ptys_.find(pty_id);
        if (it == ptys_.end()) return;
        int fd = it->second.fd;
        char buf[4096];
        while (!g_stop.load()) {
            int n = ax_read(fd, buf, sizeof buf);
            if (n > 0) {
                broadcast(pty_id, std::string(buf, (size_t)n));
                continue;
            }
            if (n == 0) break;                       // bash morreu
            if (ax_alive(fd, it->second.pid)) { ax_sleep_ms(25); continue; }
            break;
        }
        broadcast(pty_id, "\r\n\x1b[38;5;244m[conexão do terminal encerrada — Ctrl+Enter recomeça]\x1b[0m\r\n");
        close_fd(pty_id);
    }

    void write(const std::string& pty_id, const std::string& data) {
        std::lock_guard<std::mutex> lk(clients_m_);
        auto it = ptys_.find(pty_id);
        if (it == ptys_.end() || it->second.fd < 0) return;
        int rc = ax_write(it->second.fd, data.data(), data.size());
        (void)rc;
    }

    void resize(const std::string& pty_id, int cols, int rows) {
        auto it = ptys_.find(pty_id);
        if (it == ptys_.end() || it->second.fd < 0) return;
#ifdef _WIN32
        ax_pty_resize(it->second.fd, cols, rows);
#else
        struct winsize ws{};
        ws.ws_col = (unsigned short)std::max(10, std::min(cols, 500));
        ws.ws_row = (unsigned short)std::max(4, std::min(rows, 200));
        ::ioctl(it->second.fd, TIOCSWINSZ, &ws);
#endif
    }

    void attach(const std::string& pty_id, int sock) {
        std::lock_guard<std::mutex> lk(clients_m_);
        clients_[pty_id].push_back(sock);
    }

    void detach(int sock) {
        std::lock_guard<std::mutex> lk(clients_m_);
        for (auto& kv : clients_) {
            auto& v = kv.second;
            v.erase(std::remove(v.begin(), v.end(), sock), v.end());
        }
    }

    void close_fd(const std::string& pty_id) {
        auto it = ptys_.find(pty_id);
        if (it != ptys_.end()) {
            if (it->second.fd >= 0) ax_proc_kill(it->second.pid), ax_close(it->second.fd);
            ptys_.erase(it);
        }
        std::lock_guard<std::mutex> lk(clients_m_);
        clients_.erase(pty_id);
    }

    bool alive(const std::string& pty_id) {
        auto it = ptys_.find(pty_id);
        return it != ptys_.end() && it->second.fd >= 0 && ax_alive(it->second.fd, it->second.pid);
    }

private:
    // "processo ainda vive?" — POSIX: kill(pid,0) · Windows: HANDLE do registro
    static bool ax_alive(int fd, int pid) {
#ifdef _WIN32
        (void)fd;
        return ax_proc_alive(pid);
#else
        return pid <= 0 || ::kill(pid, 0) == 0;
#endif
    }
    void broadcast(const std::string& pty_id, const std::string& data) {
        std::lock_guard<std::mutex> lk(clients_m_);
        auto cit = clients_.find(pty_id);
        if (cit == clients_.end()) return;
        std::string ev = "data: " + json{{"type","out"},{"text", data}}.dump() + "\n\n";
        for (int sock : cit->second) {
            int rc = ax_send(sock, ev.data(), (int)ev.size(), 0);
            (void)rc;
        }
    }
    std::unordered_map<std::string, std::vector<int>> clients_;
    std::mutex clients_m_;
};

// ------------------------------------------------------------------ globals do servidor
static Sessions* SESS = nullptr;
// USERS/AUTH (usuários + sessões) são declarados junto das classes de acesso
static Memories* MEM = nullptr;
static TermHub TERM;

// --------------------------------------------- downloader de modelos (v1.2)
// curl em thread; progresso consultável em GET /api/models/download. O
// tamanho total é lido do Content-Length pelo wrapper abaixo.
static struct ModelDownloader {
    std::mutex m;
    bool running = false, done = false;
    std::string file, error;
    uint64_t got = 0, total = 0;

    json snapshot() {
        return json{{"running", running}, {"done", done}, {"file", file},
                    {"got", got}, {"total", total},
                    {"pct", total ? (int)(got * 100 / total) : 0}, {"error", error}};
    }
} g_dl;

// arquivo de modelo escolhido (model_choice.txt no ~/Axion) — o main lê isso
// quando existe em vez do default GGUF
static std::string active_model_file() {
    std::string choice_path = CFG.axion_dir + "/model_choice.txt";
    std::ifstream f(choice_path);
    std::string line;
    if (f && std::getline(f, line)) {
        while (!line.empty() && (line.back() == '\n' || line.back() == '\r' || line.back() == ' ')) line.pop_back();
        if (!line.empty() && line.find('/') == std::string::npos
            && line.find("..") == std::string::npos) {
            std::string full = CFG.axion_dir + "/models/" + line;
            struct stat st;
            if (::stat(full.c_str(), &st) == 0) return line;
        }
    }
    // default: o GGUF que o start.sh baixa
    return getenv_str("AXION_MODEL_FILE", "qwen2.5-1.5b-instruct-q4_k_m.gguf");
}

// ------------------------------------------------------------------ system prompts (arquitetura OpenCode)
// Núcleo curto de identidade (axion.md) + módulos por contexto (axion_web.md,
// axion_code.md). A lição do OpenCode: prompt-base mínimo e nítido sobre PAPÉIS,
// ferramentas descritas por modo, e blocos do harness marcados com tags — é isso
// que impede o modelo de "responder como se fosse o usuário".
static std::string PROMPT_CORE, PROMPT_CHAT, PROMPT_CODE;

static void load_prompts() {
    std::string base = CFG.axion_dir + "/system";
    std::string core = file_slurp(base + "/axion.md");
    PROMPT_CORE = trim(core).empty()
        ? "Você é o Axion, assistente de IA pessoal rodando no aparelho do usuário. "
          "PT-BR direto e honesto. Você responde SEMPRE como assistente: nunca escreve "
          "mensagens em nome do usuário."
        : trim(core);
    std::string web = file_slurp(base + "/axion_web.md");
    PROMPT_CHAT = trim(web).empty() ? PROMPT_CORE : PROMPT_CORE + "\n\n" + trim(web);
    // modo CODE: núcleo + módulo de agente (ferramentas RUN:/SKILL:/MCP:)
    std::string code = file_slurp(base + "/axion_code.md");
    PROMPT_CODE = trim(code).empty()
        ? PROMPT_CORE + R"(

## Modo CODE — ferramentas
Terminal: para executar, escreva UMA linha `RUN: <comando>` (fora de bloco de código, no máximo 2 por resposta; depois pare — o usuário aprova). A saída real volta num bloco <terminal-output> (mensagem do HARNESS, não do usuário): interprete antes de pedir o próximo; nunca invente saída; nunca repita comando idêntico. Skills: a lista vem em <available_skills>; carregue com UMA linha `SKILL: <id>`.)"
        : PROMPT_CORE + "\n\n" + trim(code);
}

// ------------------------------------------------------------------ skills (padrão SKILL.md do OpenCode)
// ~/Axion/skills/<id>/SKILL.md com frontmatter (name, description) + corpo em MD.
// Disclosure progressivo: no prompt entra SÓ id/nome/descrição; o corpo carrega
// sob demanda quando o modelo escreve "SKILL: <id>" (equivalente em protocolo de
// texto à tool "skill" do OpenCode).

// definidos mais abaixo (util de texto) — o bloco de skills/MCP vem antes deles
static std::string json_str(const json& j, const char* k, const std::string& dflt);
static int json_int(const json& j, const char* k, int dflt);
struct SkillInfo { std::string id, name, desc, body; };
static std::vector<SkillInfo> SKILLS;
static std::mutex SKILLS_M;

static std::vector<std::string> list_subdirs(const std::string& d) {
    std::vector<std::string> out;
    for (auto& n : ax_listdir(d)) {
        std::string full = d + "/" + n;
        struct stat st{};
        if (::stat(full.c_str(), &st) == 0 && S_ISDIR(st.st_mode)) out.push_back(n);
    }
    std::sort(out.begin(), out.end());
    return out;
}

static void load_skills() {
    std::lock_guard<std::mutex> lk(SKILLS_M);
    SKILLS.clear();
    for (auto& id : list_subdirs(CFG.axion_dir + "/skills")) {
        std::string raw = file_slurp(CFG.axion_dir + "/skills/" + id + "/SKILL.md");
        if (trim(raw).empty()) continue;
        SkillInfo sk;
        sk.id = id;
        // frontmatter: ---\nname: ...\ndescription: ...\n---
        std::vector<std::string> lines = split(raw, '\n');
        size_t i = 0;
        if (!lines.empty() && trim(lines[0]) == "---") {
            for (i = 1; i < lines.size(); i++) {
                std::string l = trim(lines[i]);
                if (l == "---") { i++; break; }
                if (starts_with(l, "name:")) sk.name = trim(l.substr(5));
                else if (starts_with(l, "description:")) sk.desc = trim(l.substr(12));
            }
        }
        if (sk.name.empty()) sk.name = id;
        for (; i < lines.size(); i++) {
            sk.body += lines[i];
            sk.body += "\n";
        }
        SKILLS.push_back(std::move(sk));
    }
}

/** lista <available_skills> pro system prompt (id/nome/descrição — corpo NÃO entra) */
static std::string skills_block() {
    std::lock_guard<std::mutex> lk(SKILLS_M);
    if (SKILLS.empty()) return "";
    std::string out = "\n\n<available_skills>\nSkills: instruções especializadas para tarefas específicas. "
                      "Quando a tarefa combinar com uma, carregue-a escrevendo UMA linha `SKILL: <id>` "
                      "(carrega uma vez por conversa; o conteúdo chega como mensagem do harness):\n";
    for (auto& sk : SKILLS)
        out += "  <skill id=\"" + sk.id + "\">" + sk.name + " — " + sk.desc.substr(0, 300) + "</skill>\n";
    out += "</available_skills>";
    return out;
}

/** ids de "SKILL: x" na resposta (máx. 2, sem duplicar) */
static std::vector<std::string> parse_skill_ids(const std::string& text) {
    std::vector<std::string> out;
    std::regex re(R"(^\s*SKILL:\s*([A-Za-z0-9_.\-]+)\s*$)", std::regex::multiline);
    std::sregex_iterator it(text.begin(), text.end(), re), end;
    for (; it != end && out.size() < 2; ++it) {
        std::string id = it->str(1);
        bool dup = false;
        for (auto& o : out) if (o == id) dup = true;
        if (!dup) out.push_back(id);
    }
    return out;
}

static bool skill_loaded(const json& messages, const std::string& id) {
    std::string tag = "[SKILL CARREGADO: " + id + "]";
    for (auto& m : messages)
        if (m.value("role", "") == "user" && m.value("content", "").find(tag) != std::string::npos)
            return true;
    return false;
}

static std::string skill_message(const SkillInfo& sk) {
    std::string out = "[SKILL CARREGADO: " + sk.id + "]\n";
    out += "<skill_content name=\"" + sk.name + "\">\n" + trim(sk.body) + "\n</skill_content>\n";
    out += "Instruções da skill acima: siga-as nesta resposta. Não repita nem cite o bloco.";
    return out;
}

// ------------------------------------------------------------------ MCP (Model Context Protocol, stdio) v1
// ~/Axion/mcp.json: {"servers":[{"name":"x","command":"npx","args":["-y","..."]}]}.
// Processo sobe LAZY (primeiro uso), JSON-RPC 2.0 por linhas no stdin/stdout.
// A ferramenta vira protocolo de texto: "MCP: <servidor> <ferramenta> {json}"
// (mesma fila de aprovação do RUN: — é execução de código de terceiros).
struct McpTool { std::string name, desc; json schema; };
struct McpServer {
    std::string name, command, err;
    std::vector<std::string> args;
    int pid = -1;             // POSIX: pid · Windows: fd dono do HANDLE
    int in_fd = -1, out_fd = -1;
    bool started = false, failed = false;
    std::vector<McpTool> tools;
    int next_id = 1;
    std::mutex m;
};
static std::deque<McpServer> MCPS;   // deque: elementos não mudam de lugar (mutex é imóvel)
static std::mutex MCPS_M;
static bool MCPS_CFG_LOADED = false;

static void mcp_load_config() {
    std::lock_guard<std::mutex> lk(MCPS_M);
    if (MCPS_CFG_LOADED) return;
    MCPS_CFG_LOADED = true;
    std::string raw = file_slurp(CFG.axion_dir + "/mcp.json");
    if (trim(raw).empty()) return;
    json j = json::parse(raw, nullptr, false);
    if (j.is_discarded()) return;
    const json* arr = nullptr;
    if (j.is_array()) arr = &j;
    else if (j.contains("servers") && j["servers"].is_array()) arr = &j["servers"];
    if (!arr) return;
    for (auto& e : *arr) {
        if (!e.is_object()) continue;
        MCPS.emplace_back();
        McpServer& srv = MCPS.back();
        srv.name = json_str(e, "name", "");
        srv.command = json_str(e, "command", "");
        if (srv.name.empty() || srv.command.empty()) {
            MCPS.pop_back();
            continue;
        }
        if (e.contains("args") && e["args"].is_array())
            for (auto& a : e["args"]) if (a.is_string()) srv.args.push_back(a.get<std::string>());
    }
}

static void mcp_stop(McpServer& srv) {
    if (srv.in_fd >= 0) ax_close(srv.in_fd);
    if (srv.out_fd >= 0) ax_close(srv.out_fd);
    srv.in_fd = srv.out_fd = -1;
    if (srv.pid > 0) ax_proc_kill(srv.pid);
    srv.pid = -1;
}

static bool mcp_write_line(McpServer& srv, const std::string& line) {
    std::string data = line + "\n";
    const char* p = data.data();
    size_t left = data.size();
    while (left > 0) {
        int n = ax_write(srv.in_fd, p, left);
        if (n <= 0) return false;
        p += n; left -= (size_t)n;
    }
    return true;
}

/** lê UMA linha do stdout do servidor (deadline em segundos); "" = timeout/morte */
static std::string mcp_read_line(McpServer& srv, int timeout_s) {
    std::string acc;
    auto deadline = Clock::now() + std::chrono::seconds(timeout_s);
    char buf[16384];
    while (Clock::now() < deadline) {
        ax_pollfd pfd{srv.out_fd, AX_POLLIN, 0};
        int pr = ax_poll(&pfd, 1, 250);
        if (pr < 0) return "";
        if (pr == 0) {
            if (srv.pid > 0 && !ax_proc_alive(srv.pid)) return "";
            continue;
        }
        int n = ax_read(srv.out_fd, buf, sizeof buf);
        if (n <= 0) return "";
        acc.append(buf, (size_t)n);
        size_t pos = acc.find('\n');
        if (pos != std::string::npos) return acc.substr(0, pos);
        if (acc.size() > 4u * 1024 * 1024) return "";
    }
    return "";
}

/** uma chamada JSON-RPC; ignora notifications do servidor; "" = falhou */
static json mcp_rpc(McpServer& srv, const std::string& method, const json& params, int timeout_s = 40) {
    std::lock_guard<std::mutex> lk(srv.m);
    int id = srv.next_id++;
    json req{{"jsonrpc", "2.0"}, {"id", id}, {"method", method}, {"params", params}};
    if (!mcp_write_line(srv, req.dump())) return json();
    for (int guard = 0; guard < 64; guard++) {
        std::string line = mcp_read_line(srv, timeout_s);
        if (line.empty()) return json();
        json j = json::parse(line, nullptr, false);
        if (j.is_discarded() || !j.is_object()) continue;
        if (json_int(j, "id", -1) == id) return j;
        // notification do servidor (logMessage etc.): descarta e segue lendo
    }
    return json();
}

// Início de servidor: MCPS_M protege SÓ a leitura de config; o estado de cada
// servidor (fds, handshake, tools) é serializado por srv.m em chamadas curtas —
// mcp_rpc trava srv.m durante a ida-e-volta toda, então duas threads não
// intercalam JSON-RPC no mesmo processo.
static bool mcp_start(McpServer& srv) {
    {
        std::lock_guard<std::mutex> lk(srv.m);
        if (srv.started) return !srv.failed;
        srv.started = true;
    }
    AxPipe in_p, out_p;
    if (!ax_pipe(&in_p) || !ax_pipe(&out_p)) {
        std::lock_guard<std::mutex> lk(srv.m);
        srv.failed = true; srv.err = "pipe falhou";
        return false;
    }
#ifdef _WIN32
    // Windows: CreateProcess com stdin/stdout nos pipes (cmdline única).
    // npx precisa de "cmd /c" (é .cmd, não .exe); exe direto dispensa.
    std::string base = srv.command;
    std::string ext = base.size() > 4 ? to_lower(base.substr(base.size() - 4)) : "";
    std::string cmdline = (ext == ".cmd" || ext == ".bat" || base == "npx" || base == "node")
        ? "cmd /c " + win_q(base) : win_q(base);
    for (auto& a : srv.args) cmdline += " " + win_q(a);
    if (!ax_spawn_pipes(cmdline, &in_p, &out_p, "")) {
        std::lock_guard<std::mutex> lk(srv.m);
        srv.failed = true; srv.err = "CreateProcess falhou (" + srv.command + ")";
        return false;
    }
    srv.in_fd = in_p.wr;      // escreve no stdin do processo
    srv.out_fd = out_p.rd;    // lê o stdout
    srv.pid = in_p.wr;        // fd dono do HANDLE: ax_proc_alive/ax_proc_kill
#else
    pid_t pid = ::fork();
    if (pid == 0) {
        ::close(in_p.wr); ::close(out_p.rd);
        ::dup2(in_p.rd, STDIN_FILENO);
        ::dup2(out_p.wr, STDOUT_FILENO);
        ::close(in_p.rd); ::close(out_p.wr);
        ::setenv("TERM", "dumb", 1);
        std::vector<char*> argv;
        argv.push_back((char*)srv.command.c_str());
        for (auto& a : srv.args) argv.push_back((char*)a.c_str());
        argv.push_back(nullptr);
        ::execvp(srv.command.c_str(), argv.data());
        ::_exit(127);
    }
    ::close(in_p.rd); ::close(out_p.wr);
    srv.pid = pid;
    srv.in_fd = in_p.wr;
    srv.out_fd = out_p.rd;
#endif
    json init = mcp_rpc(srv, "initialize",
        {{"protocolVersion", "2025-06-18"},
         {"capabilities", json::object()},
         {"clientInfo", {{"name", "axiond"}, {"version", VERSION}}}}, 25);
    if (init.is_null() || !init.contains("result")) {
        mcp_stop(srv);
        std::lock_guard<std::mutex> lk(srv.m);
        srv.failed = true; srv.err = "initialize sem resposta";
        return false;
    }
    if (!mcp_write_line(srv, json{{"jsonrpc", "2.0"}, {"method", "notifications/initialized"}}.dump())) {
        mcp_stop(srv);
        std::lock_guard<std::mutex> lk(srv.m);
        srv.failed = true; srv.err = "processo morreu no handshake";
        return false;
    }
    json tools = mcp_rpc(srv, "tools/list", json::object(), 30);
    std::vector<McpTool> listed;
    if (tools.contains("result") && tools["result"].is_object() &&
        tools["result"].contains("tools") && tools["result"]["tools"].is_array()) {
        for (auto& t : tools["result"]["tools"]) {
            if (!t.is_object()) continue;
            McpTool mt;
            mt.name = json_str(t, "name", "");
            if (mt.name.empty()) continue;
            mt.desc = json_str(t, "description", "");
            if (t.contains("inputSchema") && t["inputSchema"].is_object()) mt.schema = t["inputSchema"];
            listed.push_back(std::move(mt));
        }
    }
    if (listed.empty()) {
        mcp_stop(srv);
        std::lock_guard<std::mutex> lk(srv.m);
        srv.failed = true; srv.err = "nenhuma ferramenta listada";
        return false;
    }
    std::lock_guard<std::mutex> lk(srv.m);
    srv.tools = std::move(listed);
    return true;
}

/** executa tools/call e devolve resultado no formato de resultado de comando (UI-friendly) */
static json mcp_call(const std::string& server, const std::string& tool, const json& args) {
    mcp_load_config();
    McpServer* srv = nullptr;
    {
        std::lock_guard<std::mutex> lk(MCPS_M);
        for (auto& s : MCPS) if (s.name == server) srv = &s;
    }
    if (!srv) return json{{"cmd", "MCP: " + server + " " + tool}, {"blocked", true},
                          {"why", "servidor MCP não existe no mcp.json"}, {"code", nullptr}, {"out", ""}, {"err", ""}};
    if (!mcp_start(*srv))
        return json{{"cmd", "MCP: " + server + " " + tool}, {"blocked", true},
                    {"why", "servidor MCP indisponível (" + srv->err + ")"}, {"code", nullptr}, {"out", ""}, {"err", ""}};
    json params{{"name", tool}, {"arguments", args.is_object() ? args : json::object()}};
    json r = mcp_rpc(*srv, "tools/call", params, 90);
    if (r.is_null() || !r.contains("result")) {
        std::string msg = r.contains("error") ? json_str(r["error"], "message", "") : "sem resposta";
        return json{{"cmd", "MCP: " + server + " " + tool}, {"blocked", true},
                    {"why", msg}, {"code", nullptr}, {"out", ""}, {"err", ""}};
    }
    std::string text;
    if (r["result"].contains("content") && r["result"]["content"].is_array())
        for (auto& c : r["result"]["content"])
            if (c.is_object() && c.contains("text") && c["text"].is_string())
                text += c["text"].get<std::string>() + "\n";
    if (text.empty()) text = "(sem saída da ferramenta)";
    if (text.size() > 6000) text = text.substr(0, 6000) + "\n[...truncada]";
    return json{{"cmd", "MCP: " + server + " " + tool}, {"blocked", false},
                {"code", r["result"].value("isError", false) ? 1 : 0}, {"out", text}, {"err", ""}};
}

/** bloco <mcp_servers> pro system prompt (só modo code — sobe processos lazy) */
static std::string mcp_block() {
    mcp_load_config();
    std::vector<std::string> names;
    {
        std::lock_guard<std::mutex> lk(MCPS_M);
        if (MCPS.empty()) return "";
        for (auto& s : MCPS) names.push_back(s.name);
    }
    std::string out = "\n\n<mcp_servers>\nServidores MCP conectados (ferramentas externas). "
                      "Chame escrevendo UMA linha `MCP: <servidor> <ferramenta> {args json}` "
                      "(máx. 2 por resposta; precisa de aprovação, como o RUN:):\n";
    for (auto& name : names) {
        McpServer* srv = nullptr;
        {
            std::lock_guard<std::mutex> lk(MCPS_M);
            for (auto& s : MCPS) if (s.name == name) srv = &s;
        }
        if (!srv) continue;
        if (!mcp_start(*srv)) {
            out += "  <server name=\"" + srv->name + "\" state=\"indisponível (" + srv->err + ")\"/>\n";
            continue;
        }
        std::vector<McpTool> tools_copy;
        {
            std::lock_guard<std::mutex> lk(srv->m);
            tools_copy = srv->tools;
        }
        out += "  <server name=\"" + srv->name + "\">\n";
        for (auto& t : tools_copy) {
            std::string args_hint = t.schema.is_null() ? "{}" : t.schema.dump();
            if (args_hint.size() > 1500) args_hint = args_hint.substr(0, 1500) + "...";
            std::string desc = t.desc;
            if (desc.size() > 400) desc = desc.substr(0, 400) + "...";
            out += "    <tool name=\"" + t.name + "\">" + desc + " | args: " + args_hint + "</tool>\n";
        }
        out += "  </server>\n";
    }
    out += "</mcp_servers>";
    return out;
}

/** chamadas "MCP: srv tool {json}" na resposta (máx. 2) */
static std::vector<json> parse_mcp_calls(const std::string& text) {
    std::vector<json> out;
    std::regex re(R"(^\s*MCP:\s*([A-Za-z0-9_.\-]+)\s+([A-Za-z0-9_.\-]+)\s*(\{.*)?\s*$)", std::regex::multiline);
    std::sregex_iterator it(text.begin(), text.end(), re), end;
    for (; it != end && out.size() < 2; ++it) {
        std::string srv = it->str(1), tool = it->str(2), args_raw = it->str(3);
        bool dup = false;
        for (auto& o : out)
            if (json_str(o, "server", "") == srv && json_str(o, "tool", "") == tool &&
                json_str(o, "args", "") == trim(args_raw)) dup = true;
        if (dup) continue;
        out.push_back(json{{"server", srv}, {"tool", tool}, {"args", trim(args_raw)}});
    }
    return out;
}

// ------------------------------------------------------------------ agente (loop RUN: + memórias + busca)
static std::vector<std::string> parse_run_cmds(const std::string& text) {
    std::vector<std::string> out;
    std::regex re(R"(^\s*RUN:\s*(.+?)\s*$)", std::regex::multiline);
    std::sregex_iterator it(text.begin(), text.end(), re), end;
    for (; it != end && out.size() < 3; ++it) {
        std::string c = it->str(1);
        bool dup = false;
        for (auto& o : out) if (o == c) dup = true;
        if (!dup) out.push_back(c);
    }
    return out;
}

// executa com shell + timeout; retorna JSON p/ o modelo e p/ a UI
// bash real: no Termux nem sempre há /bin/bash (o termux-exec remapeia quando há)
static const char* shell_path() {
    static const char* s = nullptr;
    if (s) return s;
#ifdef _WIN32
    // powershell do sistema (pwsh se instalado) — o "bash" do Windows
    if (const char* pw = ::getenv("AXION_SHELL"); pw && *pw) { s = pw; return s; }
    s = "powershell";
    return s;
#else
    if (const char* sh = ::getenv("SHELL"); sh && *sh && file_exists(sh)) s = sh;
    else if (file_exists("/bin/bash")) s = "/bin/bash";
    else if (const char* pfx = ::getenv("PREFIX"); pfx && *pfx) {
        static std::string p;
        p = std::string(pfx) + "/bin/bash";
        s = file_exists(p) ? p.c_str() : "/bin/sh";
    } else s = "/bin/sh";
    return s;
#endif
}

static json run_command(const std::string& cmd, const std::string& cwd, std::string* new_cwd) {
    for (auto& [re, why] : DANGER) {
        std::smatch m;
        if (std::regex_search(cmd, m, re)) {
            json r{{"cmd", cmd}, {"blocked", true}, {"why", why}, {"code", nullptr},
                   {"out", ""}, {"err", ""}};
            return r;
        }
    }
    std::string c = trim(cmd);
    if (starts_with(c, "cd ")) {
        std::string target = c.substr(3);
        target = trim(replace_all(replace_all(target, "\"", ""), "'", ""));
        std::string p = target[0] == '/' ? target : cwd + "/" + target;
        // resolve na unha (sem realpath — pode não existir)
        std::vector<std::string> parts;
        for (auto& seg : split(p, '/')) {
            if (seg.empty() || seg == ".") continue;
            if (seg == "..") { if (!parts.empty()) parts.pop_back(); continue; }
            parts.push_back(seg);
        }
        std::string resolved = parts.empty() ? "/" : "";
        for (auto& seg : parts) resolved += "/" + seg;
        if (file_exists(resolved)) {
            *new_cwd = resolved;
            return json{{"cmd", cmd}, {"blocked", false}, {"cwd", resolved},
                        {"code", 0}, {"out", ""}, {"err", ""}};
        }
        return json{{"cmd", cmd}, {"blocked", true}, {"why", "diretório não existe"},
                    {"code", 1}, {"out", ""}, {"err", ""}};
    }
    // executa: shell -c com timeout (thread mata depois de CMD_TIMEOUT)
    std::string out, err;
    int code = 0;
    AxPipe pipe_out, pipe_err;
#ifdef _WIN32
    // powershell -Command "<cmd>" com stdout/stderr capturados. $LASTEXITCODE
    // devolve o código de saída real do comando (ou 0 se foi cmdlet puro).
    std::string cmdline = std::string("powershell -NoProfile -NonInteractive -Command \"")
                        + replace_all(cmd, "\"", "'")
                        + "; exit $LASTEXITCODE\"";
    if (!ax_spawn_capture(cmdline, &pipe_out, &pipe_err, cwd)) {
        return json{{"cmd", cmd}, {"blocked", false}, {"code", 127},
                    {"out", ""}, {"err", "não conseguiu subir o shell"}};
    }
    int pfd_out = pipe_out.rd, pfd_err = pipe_err.rd;
    int pid_fd = pfd_out;   // ax_spawn_capture: proc é dono dos dois fds
#else
    if (!ax_pipe(&pipe_out) || !ax_pipe(&pipe_err)) {
        return json{{"cmd", cmd}, {"blocked", false}, {"code", 127},
                    {"out", ""}, {"err", "pipe falhou"}};
    }
    pid_t pid = ::fork();
    if (pid == 0) {
        ::close(pipe_out.rd); ::close(pipe_err.rd);
        ::dup2(pipe_out.wr, STDOUT_FILENO); ::dup2(pipe_err.wr, STDERR_FILENO);
        ::close(pipe_out.wr); ::close(pipe_err.wr);
        if (!cwd.empty()) ::chdir(cwd.c_str());
        ::setenv("TERM", "dumb", 1);
        ::execl(shell_path(), "bash", "-c", cmd.c_str(), (char*)nullptr);
        ::_exit(127);
    }
    ::close(pipe_out.wr); ::close(pipe_err.wr);
    int pfd_out = pipe_out.rd, pfd_err = pipe_err.rd;
    int pid_fd = -1; (void)pid_fd;
    int pid_ = pid;
#endif
    auto deadline = Clock::now() + std::chrono::seconds(CFG.cmd_timeout_s);
    auto read_all = [&](int fd, std::string& into) {
        char buf[8192];
        for (;;) {
            ax_pollfd pfd{fd, AX_POLLIN, 0};
            int pr = ax_poll(&pfd, 1, 200);
            if (pr <= 0) {
                if (Clock::now() >= deadline) return;
#ifdef _WIN32
                if (!ax_proc_alive(pid_fd)) { /* drena */ }
#else
                int st; if (::waitpid(pid_, &st, WNOHANG) != 0) { /* drena */ }
#endif
                continue;
            }
            int n = ax_read(fd, buf, sizeof buf);
            if (n <= 0) return;
            into.append(buf, (size_t)n);
            if (into.size() > 200000) return;   // teto
        }
    };
    std::thread t_out([&]{ read_all(pfd_out, out); });
    std::thread t_err([&]{ read_all(pfd_err, err); });
    // espera com timeout
    int status = 0;
    bool timed_out = false;
    for (;;) {
#ifdef _WIN32
        if (!ax_proc_alive(pid_fd)) { status = 0; break; }
#else
        pid_t w = ::waitpid(pid_, &status, WNOHANG);
        if (w == pid_) break;
#endif
        if (Clock::now() >= deadline) {
#ifdef _WIN32
            ax_proc_kill(pid_fd);
#else
            ::kill(pid_, SIGKILL);
            ::waitpid(pid_, &status, 0);
#endif
            err += "\n[timeout " + std::to_string(CFG.cmd_timeout_s) + "s — comando morto]";
            code = 124;
            timed_out = true;
            break;
        }
        ax_sleep_ms(60);
    }
    t_out.join(); t_err.join();
    ax_close(pfd_out); ax_close(pfd_err);
#ifndef _WIN32
    if (code != 124 && !timed_out) code = WIFEXITED(status) ? WEXITSTATUS(status) : 130;
#else
    (void)timed_out;   // código de saída do powershell não vêm pelo pipe (0/124 bastam)
#endif
    // normaliza cwd (comandos podem ter usado cd)
    if (new_cwd && starts_with(trim(cmd), "cd")) *new_cwd = *new_cwd;   // tratado acima
    auto cut = [](std::string s) { return s.size() > 4000 ? s.substr(s.size() - 4000) : s; };
    return json{{"cmd", cmd}, {"blocked", false}, {"code", code},
                {"out", cut(out)}, {"err", cut(err)}};
}

static std::string tool_message(const std::vector<json>& results, const std::string& cwd) {
    // a saída REAL é a única verdade sobre o terminal — e o modelo precisa saber
    // onde ela aconteceu (o cwd evita o modelo confundir com um Linux de desktop).
    // O bloco vai dentro de <terminal-output> (mensagem do HARNESS, não do usuário
    // — arquétipo do OpenCode: o modelo distingue input de sistema de fala humana).
    std::string s = "[SAÍDA DO TERMINAL — rodou em " + (cwd.empty() ? std::string(getenv("HOME")) : cwd) + "]\n";
    s += "ESTA saída é o único fato sobre o terminal. NÃO invente arquivos, donos, datas ou permissões que não estejam aqui.\n";
    s += "<terminal-output>\n";
    for (auto& r : results) {
        s += "$ " + r.value("cmd","") + "\n";
        if (r.value("blocked", false)) {
            s += "BLOQUEADO POR SEGURANÇA (" + r.value("why","") + "). Não tente de novo.\n";
        } else {
            s += "exit=" + std::to_string(r.value("code",0)) + "\n";
            std::string o = r.value("out",""), e = r.value("err","");
            if (trim(o).size()) s += o + "\n";
            if (trim(e).size()) s += "[stderr] " + e + "\n";
            if (!trim(o).size() && !trim(e).size()) s += "(sem saída)\n";
        }
    }
    s += "</terminal-output>\n";
    s += "[FIM DA SAÍDA] Mensagem do HARNESS (não do usuário). Interprete e continue. Não invente saída.";
    return s;
}

// extrai fatos pra memória de longo prazo: 2ª chamada curta ao modelo
static void memory_extract(const std::string& user_text, const std::string& assistant_text) {
    if (!MEM || !MEM->ok()) return;
    // heurística barata antes de gastar geração: guarda fatos pessoais explícitos
    static const std::regex hint(R"((eu\s+(?:sou|tenho|gosto|odeio|moro|chamo|uso|estudo|faço|queria|pretendo)|meu\s+(?:nome|aniversário|jogo|time|celular|pc)|minha\s+(?:idade|irma|mae|escola)))", std::regex::icase);
    if (!std::regex_search(user_text, hint)) return;   // só guarda quando parece durável
    json msgs = json::array({json{{"role","system"},
        {"content","Sistema de memória. Extraia fatos permanentes sobre o USUÁRIO da mensagem dele. "
                    "Uma linha curta por fato. Se não houver, responda apenas NADA. "
                    "Exemplo — usuário: 'Meu nome é suxd e uso Gentoo' → resposta: 'O nome do usuário é suxd, ele usa Gentoo'"}},
        json{{"role","user"},{"content", user_text.substr(0, 1200)}}});
    GenParams p; p.temp = 0.1f; p.max_tokens = 80;
    std::string prompt = AX_ENGINE.apply_chat_template(msgs, true);
    std::string out = AX_ENGINE.generate(prompt, p, nullptr);
    for (auto& line : split(out, '\n')) {
        std::string l = line;
        // corta sujeira de fim de geração: NADA subsequente, <, |im_end| etc
        for (const char* marker : {"NADA", "nada", "<|im_end|>", "|im_end|>", "<|", "<"}) {
            size_t pos = (marker == std::string("NADA") || marker == std::string("nada"))
                         ? std::string::npos : std::string::npos;
            (void)pos;
        }
        size_t cut = l.find("NADA");
        if (cut == std::string::npos) cut = l.find("nada");
        if (cut != std::string::npos && cut > 0) l = l.substr(0, cut);
        size_t lt = l.find('<');
        if (lt != std::string::npos) l = l.substr(0, lt);
        l = trim(l);
        std::string low = to_lower(l);
        if (l.size() < 8) continue;
        if (low == "nada" || starts_with(low, "nada.") || starts_with(low, "nada ") ||
            starts_with(low, "não") || starts_with(low, "nao") || low.find("sem fato") != std::string::npos) continue;
        if (low.find("fato durável") != std::string::npos || low.find("fato permanente") != std::string::npos) continue;
        MEM->add(l);
    }
}

// ------------------------------------------------------------------ util de texto p/ web e gateway (v0.11)

// leitura segura de campos JSON (não joga exceção com tipo errado/ausente)
static std::string json_str(const json& j, const char* k, const std::string& dflt) {
    if (!j.is_object()) return dflt;
    auto it = j.find(k);
    if (it == j.end() || !it->is_string()) return dflt;
    return it->get<std::string>();
}
static bool json_bool(const json& j, const char* k, bool dflt) {
    if (!j.is_object()) return dflt;
    auto it = j.find(k);
    if (it == j.end() || !it->is_boolean()) return dflt;
    return it->get<bool>();
}
static bool json_bool_exists(const json& j, const char* k) {
    return j.is_object() && j.contains(k) && j[k].is_boolean();
}
static int json_int(const json& j, const char* k, int dflt) {
    if (!j.is_object()) return dflt;
    auto it = j.find(k);
    if (it == j.end() || !it->is_number()) return dflt;
    return it->get<int>();
}

// tira bytes inválidos de UTF-8 (páginas latin-1 etc.) — o json::dump jogaria exceção
static std::string utf8_sanitize(const std::string& in) {
    std::string out; out.reserve(in.size());
    size_t i = 0, n = in.size();
    while (i < n) {
        unsigned char c = (unsigned char)in[i];
        if (c < 0x80) { out += (char)c; i++; continue; }
        int len = (c >= 0xF0 && c <= 0xF4) ? 4 : (c >= 0xE0 && c <= 0xEF) ? 3 : (c >= 0xC2 && c <= 0xDF) ? 2 : 0;
        bool good = len > 0 && i + (size_t)len <= n;
        for (int k = 1; good && k < len; k++)
            if (((unsigned char)in[i + k] & 0xC0) != 0x80) good = false;
        if (good) { out.append(in, i, (size_t)len); i += (size_t)len; }
        else { out += "\xEF\xBF\xBD"; i++; }          // U+FFFD no lugar do byte quebrado
    }
    return out;
}

// entidades HTML (inclui as acentuadas comuns em páginas PT-BR)
static std::string html_unescape(std::string s) {
    static const std::map<std::string, std::string> NAMED = {
        {"amp","&"},{"lt","<"},{"gt",">"},{"quot","\""},{"apos","'"},{"nbsp"," "},
        {"aacute","á"},{"eacute","é"},{"iacute","í"},{"oacute","ó"},{"uacute","ú"},
        {"Aacute","Á"},{"Eacute","É"},{"Iacute","Í"},{"Oacute","Ó"},{"Uacute","Ú"},
        {"atilde","ã"},{"otilde","õ"},{"Atilde","Ã"},{"Otilde","Õ"},{"ntilde","ñ"},{"Ntilde","Ñ"},
        {"ccedil","ç"},{"Ccedil","Ç"},{"acirc","â"},{"ecirc","ê"},{"ocirc","ô"},{"ucirc","û"},
        {"agrave","à"},{"egrave","è"},{"igrave","ì"},{"ograve","ò"},{"ugrave","ù"},
        {"auml","ä"},{"euml","ë"},{"iuml","ï"},{"ouml","ö"},{"uuml","ü"},{"szlig","ß"},
        {"ldquo","“"},{"rdquo","”"},{"lsquo","’"},{"rsquo","’"},{"bdquo","„"},{"hellip","…"},
        {"ndash","–"},{"mdash","—"},{"middot","·"},{"copy","©"},{"reg","®"},{"trade","™"},
        {"laquo","«"},{"raquo","»"},{"deg","°"},{"times","×"},{"bull","•"},{"rarr","→"},{"larr","←"},
    };
    size_t pos = 0;
    while ((pos = s.find('&', pos)) != std::string::npos) {
        size_t e = s.find(';', pos);
        if (e == std::string::npos || e > pos + 12) { pos++; continue; }
        std::string ent = s.substr(pos + 1, e - pos - 1);
        std::string rep;
        if (!ent.empty() && ent[0] == '#') {
            unsigned cp = 0;
            bool ok = false;
            if (ent.size() > 2 && (ent[1] == 'x' || ent[1] == 'X')) {
                ok = std::sscanf(ent.c_str() + 2, "%x", &cp) == 1;
            } else {
                ok = std::sscanf(ent.c_str() + 1, "%u", &cp) == 1;
            }
            if (ok && cp > 0 && cp < 0x110000) {
                if (cp < 0x80) rep = std::string(1, (char)cp);
                else if (cp < 0x800) { rep = std::string(1, (char)(0xC0 | (cp >> 6))) + std::string(1, (char)(0x80 | (cp & 0x3F))); }
                else if (cp < 0x10000) { rep = std::string(1, (char)(0xE0 | (cp >> 12))) + std::string(1, (char)(0x80 | ((cp >> 6) & 0x3F))) + std::string(1, (char)(0x80 | (cp & 0x3F))); }
                else { rep = std::string(1, (char)(0xF0 | (cp >> 18))) + std::string(1, (char)(0x80 | ((cp >> 12) & 0x3F))) + std::string(1, (char)(0x80 | ((cp >> 6) & 0x3F))) + std::string(1, (char)(0x80 | (cp & 0x3F))); }
            }
        } else {
            auto it = NAMED.find(ent);
            if (it != NAMED.end()) rep = it->second;
        }
        if (!rep.empty()) { s.replace(pos, e - pos + 1, rep); pos += rep.size(); }
        else pos++;
    }
    return s;
}

// minúsculas sem acento ("Fubá" → "fuba") — só pra comparar termos
static std::string fold(const std::string& s) {
    static const std::map<unsigned, char> BASE = {
        {0xC0,'a'},{0xC1,'a'},{0xC2,'a'},{0xC3,'a'},{0xC4,'a'},{0xC5,'a'},{0xC7,'c'},
        {0xC8,'e'},{0xC9,'e'},{0xCA,'e'},{0xCB,'e'},{0xCC,'i'},{0xCD,'i'},{0xCE,'i'},{0xCF,'i'},
        {0xD1,'n'},{0xD2,'o'},{0xD3,'o'},{0xD4,'o'},{0xD5,'o'},{0xD6,'o'},{0xD8,'o'},
        {0xD9,'u'},{0xDA,'u'},{0xDB,'u'},{0xDC,'u'},{0xDD,'y'},{0xDF,'s'}
    };
    std::string out;
    size_t i = 0;
    while (i < s.size()) {
        unsigned char c = (unsigned char)s[i];
        if (c < 0x80) {
            if (c == '\n' || c == '\r' || c == '\t') out += ' ';
            else out += (char)std::tolower(c);
            i++;
            continue;
        }
        int len = (c >= 0xF0) ? 4 : (c >= 0xE0) ? 3 : (c >= 0xC2) ? 2 : 0;
        if (len == 0 || i + (size_t)len > s.size()) { out += ' '; i++; continue; }
        unsigned cp = (c & (0xFF >> (len + 1)));
        for (int k = 1; k < len; k++) cp = (cp << 6) | ((unsigned)s[i + k] & 0x3F);
        if (cp >= 0xE0 && cp <= 0xFE) cp -= 0x20;          // minúscula → maiúscula p/ tabela
        auto it = BASE.find(cp);
        if (it != BASE.end()) { out += it->second; i += (size_t)len; continue; }
        out += ' ';                                        // outro alfabeto: separador
        i += (size_t)len;
    }
    return out;
}

// termos da pergunta (sem stopwords) — base da pontuação de trechos
static std::vector<std::string> query_terms(const std::string& q) {
    static const std::set<std::string> STOP = {
        "que","com","para","por","uma","um","uns","unas","dos","das","nao","mais","muito",
        "como","qual","quais","quando","onde","porque","porquê","quem","sobre","entre","sem",
        "pelo","pela","isso","esse","essa","este","esta","seu","sua","meu","minha","voce",
        "fazer","pode","podem","the","and","for","with","from","what","how","are","this",
        "that","you","can","your","has","have","was","were","will","not","but","its","their",
        "there","which","who","when","where","why","tambem","depois","antes","algum","alguma",
        "alguns","algumas","ele","ela","eles","elas","nos","nas","aos","ser","ter","foi","sao",
        "está","esta","ja","aqui","la","ou","nem","de","da","do","os","as","em","no","na","me",
    };
    std::vector<std::string> out;
    std::string f = fold(q);
    std::string cur;
    for (char c : f) {
        if (std::isalnum((unsigned char)c) || (unsigned char)c >= 0x80) cur += c;
        else {
            if (cur.size() >= 3 && cur.size() <= 30 && STOP.find(cur) == STOP.end()) out.push_back(cur);
            cur.clear();
        }
    }
    if (cur.size() >= 3 && cur.size() <= 30 && STOP.find(cur) == STOP.end()) out.push_back(cur);
    return out;
}

// corta em frases (fim por . ! ? seguido de espaço, ou quebra de linha)
static std::vector<std::string> sentences(const std::string& text) {
    std::vector<std::string> out;
    std::string cur;
    for (size_t i = 0; i < text.size(); i++) {
        char ch = text[i];
        cur += ch;
        bool end = (ch == '\n') ||
                   ((ch == '.' || ch == '!' || ch == '?') &&
                    (i + 1 == text.size() || text[i + 1] == ' ' || text[i + 1] == '\n'));
        if (end) {
            std::string t = trim(cur);
            if (!t.empty()) out.push_back(t);
            cur.clear();
        }
    }
    std::string t = trim(cur);
    if (!t.empty()) out.push_back(t);
    return out;
}

// quantos termos da pergunta aparecem no texto
static double term_hits(const std::string& text, const std::vector<std::string>& terms) {
    if (terms.empty()) return 0;
    std::string f = fold(text);
    double hits = 0;
    for (auto& t : terms)
        if (f.find(t) != std::string::npos) hits += 1.0;
    return hits;
}

static std::string host_of(const std::string& url) {
    std::string s = starts_with(url, "https://") ? url.substr(8) :
                    starts_with(url, "http://") ? url.substr(7) : url;
    size_t p = s.find_first_of("/?#");
    return p == std::string::npos ? s : s.substr(0, p);
}

static std::string path_of(const std::string& url) {
    size_t ps = url.find("://");
    if (ps == std::string::npos) return "/";
    size_t p = url.find('/', ps + 3);
    return p == std::string::npos ? "/" : url.substr(p);
}

// ------------------------------------------------------------------ gateway de provedores (v0.11)
// Modelos na nuvem (NVIDIA NIM, OpenAI, Anthropic, Z.AI/GLM, Gemini, OpenRouter...).
// A chave de cada provedor vive em ~/Axion/providers.json (modo 0600) e NUNCA aparece em
// argv (dá pra ler no /proc), em log ou em resposta de API: o curl recebe os cabeçalhos
// por um arquivo de configuração privado (-K), apagado logo depois do pedido.
struct ModelCaps { bool vision = false, tools = false, streaming = true, reasoning = false; };
struct ProvModel { std::string id, label; int ctx = 0; ModelCaps caps; bool fav = false; int tested = 0; };  // tested: 0 nunca, 1 ok, -1 falha
struct Provider {
    std::string id, preset, name, kind, base_url, api_key;
    bool enabled = true;
    std::vector<ProvModel> models;
};
// roteamento por tarefa: chat (Base — o modo LOL usa este), code (Coding),
// research (Search Mode — a mensagem final depois da busca) e vision (paleta de
// wallpapers). fallback é o ref "pid/mid" de reserva: o modelo da tarefa falhou
// com erro → UMA tentativa no fallback antes de desistir (Hydrogen → Flash).
struct Routing {
    std::string chat = "local", code = "local", research = "local";
    std::string vision = "auto", fallback = "";
};

struct Preset { const char* id, *name, *kind, *base, *key_url, *note, *think; };
// base URLs conferidas da sandbox em 27/11/2026: NIM/OpenRouter 200; Z.AI/Together/
// Fireworks/DeepSeek/Mistral 401 (existem, pedem chave); OpenAI/Anthropic/Gemini/Groq
// 403 só por bloqueio de região/CDN da sandbox.
static const Preset PRESETS[] = {
    {"nim",        "NVIDIA NIM",     "openai",    "https://integrate.api.nvidia.com/v1",            "https://build.nvidia.com/",                          "grátis com conta NVIDIA",              "chat_template_kwargs"},
    {"zai",        "Z.AI (GLM)",     "openai",    "https://api.z.ai/api/paas/v4",                   "https://z.ai/manage-apikey/apikey-list",             "GLM-5.x — tem plano de código",        "thinking"},
    {"openai",     "OpenAI",         "openai",    "https://api.openai.com/v1",                      "https://platform.openai.com/api-keys",               "paga por uso",                          "responses"},
    {"anthropic",  "Anthropic",      "anthropic", "https://api.anthropic.com",                      "https://console.anthropic.com/settings/keys",        "paga por uso",                          "thinking"},
    {"gemini",     "Google Gemini",  "gemini",    "https://generativelanguage.googleapis.com/v1beta","https://aistudio.google.com/apikey",                "chave grátis no AI Studio",             "thinkingConfig"},
    {"openrouter", "OpenRouter",     "openai",    "https://openrouter.ai/api/v1",                   "https://openrouter.ai/keys",                         "vários provedores numa chave",          "reasoning"},
    {"together",   "Together AI",    "openai",    "https://api.together.xyz/v1",                    "https://api.together.xyz/settings/api-keys",         "paga por uso",                          ""},
    {"fireworks",  "Fireworks",      "openai",    "https://api.fireworks.ai/inference/v1",          "https://fireworks.ai/api-keys",                      "paga por uso",                          ""},
    {"deepseek",   "DeepSeek",       "openai",    "https://api.deepseek.com/v1",                    "https://platform.deepseek.com/api_keys",             "paga por uso",                          ""},
    {"mistral",    "Mistral",        "openai",    "https://api.mistral.ai/v1",                      "https://console.mistral.ai/api-keys",                "paga por uso",                          ""},
    {"groq",       "Groq",           "openai",    "https://api.groq.com/openai/v1",                 "https://console.groq.com/keys",                      "rápido, tem faixa grátis",              ""},
    {"diskllm",    "DiskLLM local",  "openai",    "http://127.0.0.1:8080/v1",                      "https://github.com/sam-embedded/DiskLLM",            "IA pesada no Termux — pesos/KV em disco (docs)", ""},
    {"custom",     "Customizado",    "openai",    "",                                               "",                                                    "qualquer API OpenAI-compatible",        ""},
};

static json caps_json(const ModelCaps& c) {
    return json{{"vision", c.vision}, {"tools", c.tools}, {"streaming", c.streaming}, {"reasoning", c.reasoning}};
}
static ModelCaps caps_from(const json& j, const ModelCaps& dflt) {
    ModelCaps c = dflt;
    if (j.is_object() && j.contains("caps") && j["caps"].is_object()) {
        const json& k = j["caps"];
        c.vision = json_bool(k, "vision", c.vision);
        c.tools = json_bool(k, "tools", c.tools);
        c.streaming = json_bool(k, "streaming", c.streaming);
        c.reasoning = json_bool(k, "reasoning", c.reasoning);
    }
    return c;
}
static json model_json(const ProvModel& m) {
    json o{{"id", m.id}, {"label", m.label}, {"caps", caps_json(m.caps)}, {"fav", m.fav}};
    if (m.ctx > 0) o["ctx"] = m.ctx;
    if (m.tested == 1) o["tested"] = "ok";
    else if (m.tested == -1) o["tested"] = "fail";
    return o;
}
static ProvModel model_from(const json& m) {
    ProvModel pm;
    pm.id = json_str(m, "id", "");
    if (pm.id.empty()) return pm;
    pm.label = json_str(m, "label", "");
    pm.ctx = json_int(m, "ctx", 0);
    pm.caps = caps_from(m, ModelCaps{});
    pm.fav = json_bool(m, "fav", false);
    std::string tst = json_str(m, "tested", "");
    pm.tested = tst == "ok" ? 1 : tst == "fail" ? -1 : 0;
    return pm;
}
static std::string mask_key(const std::string& k) {
    if (k.empty()) return "";
    if (k.size() < 16) return "••••••";
    return k.substr(0, 3) + "…" + k.substr(k.size() - 4);
}
static std::string slug_id(const std::string& s) {
    std::string out;
    bool dash = true;
    for (char c : to_lower(s)) {
        if (std::isalnum((unsigned char)c)) { out += c; dash = false; }
        else if (!dash) { out += '-'; dash = true; }
    }
    while (!out.empty() && out.back() == '-') out.pop_back();
    if (out.empty()) out = "prov";
    if (out.size() > 40) out = out.substr(0, 40);
    return out;
}
// a chave nunca pode vazar em mensagem de erro/log
static std::string scrub_key(std::string s, const std::string& key) {
    if (!key.empty()) s = replace_all(s, key, "••••");
    s = std::regex_replace(s, std::regex(R"((sk-|nvapi-|AIza)[A-Za-z0-9_-]{6,})"), "$1…");
    return s;
}

class ProviderStore {
public:
    void init(const std::string& path) {
        path_ = path;
        std::string raw = file_slurp(path_);
        if (!raw.empty()) {
            json j = json::parse(raw, nullptr, false);
            if (!j.is_discarded() && j.is_object()) {
                if (j.contains("providers") && j["providers"].is_array())
                    for (auto& p : j["providers"]) {
                        Provider pv;
                        pv.id = json_str(p, "id", "");
                        if (pv.id.empty()) continue;
                        pv.preset = json_str(p, "preset", "custom");
                        pv.name = json_str(p, "name", pv.preset);
                        pv.kind = json_str(p, "kind", "openai");
                        pv.base_url = json_str(p, "base_url", "");
                        pv.api_key = json_str(p, "api_key", "");
                        pv.enabled = json_bool(p, "enabled", true);
                        if (p.contains("models") && p["models"].is_array())
                            for (auto& m : p["models"]) {
                                ProvModel pm = model_from(m);
                                if (!pm.id.empty()) pv.models.push_back(pm);
                            }
                        provs_.push_back(pv);
                    }
                if (j.contains("routing") && j["routing"].is_object()) {
                    routing_.chat = json_str(j["routing"], "chat", "local");
                    routing_.code = json_str(j["routing"], "code", "local");
                    routing_.research = json_str(j["routing"], "research", "local");
                    routing_.vision = json_str(j["routing"], "vision", "auto");
                    routing_.fallback = json_str(j["routing"], "fallback", "");
                }
            }
        }
        if (!file_exists(path_)) save_locked();
        ax_chmod(path_.c_str(), 0600);
    }

    json masked() {
        std::lock_guard<std::mutex> lk(m_);
        json ps = json::array();
        for (auto& p : provs_) ps.push_back(pjson(p));
        return json{{"version", 1}, {"presets", presets_json()}, {"providers", ps}, {"routing", routing_json()}};
    }
    json routing_json() {
        return json{{"chat", routing_.chat}, {"code", routing_.code}, {"research", routing_.research},
                    {"vision", routing_.vision}, {"fallback", routing_.fallback}};
    }
    Routing routing_copy() {
        std::lock_guard<std::mutex> lk(m_);
        return routing_;
    }
    bool get(const std::string& id, Provider& pv) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_)
            if (p.id == id) { pv = p; return true; }
        return false;
    }
    // ref = "pid/mid" (corta na PRIMEIRA barra — id de modelo tem barra)
    bool find(const std::string& ref, Provider& pv, ProvModel& pm) {
        size_t sl = ref.find('/');
        if (sl == std::string::npos || sl == 0 || sl + 1 >= ref.size()) return false;
        std::string pid = ref.substr(0, sl), mid = ref.substr(sl + 1);
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_)
            if (p.id == pid)
                for (auto& m : p.models)
                    if (m.id == mid) { pv = p; pm = m; return true; }
        return false;
    }
    bool upsert(const json& b, json* out, std::string* err) {
        if (!b.is_object()) { *err = "json inválido"; return false; }
        std::lock_guard<std::mutex> lk(m_);
        std::string id = json_str(b, "id", "");
        for (auto& p : provs_) {
            if (p.id != id) continue;
            if (b.contains("name")) p.name = trim(json_str(b, "name", p.name));
            if (p.name.empty()) p.name = p.preset;
            if (b.contains("kind")) p.kind = json_str(b, "kind", p.kind);
            if (b.contains("baseUrl")) p.base_url = trim(json_str(b, "baseUrl", p.base_url));
            if (json_bool_exists(b, "enabled")) p.enabled = json_bool(b, "enabled", p.enabled);
            std::string k = json_str(b, "apiKey", "");
            if (!k.empty()) p.api_key = trim(k);
            save_locked();
            *out = pjson(p);
            return true;
        }
        // novo provedor
        Provider np;
        std::string preset = json_str(b, "preset", "custom");
        const Preset* ps = nullptr;
        for (auto& x : PRESETS) if (std::string(x.id) == preset) { ps = &x; break; }
        np.preset = ps ? ps->id : "custom";
        np.kind = json_str(b, "kind", ps ? ps->kind : "openai");
        np.name = trim(json_str(b, "name", ps ? ps->name : "Provedor"));
        if (np.name.empty()) np.name = ps ? ps->name : "Provedor";
        np.base_url = trim(json_str(b, "baseUrl", ""));
        if (np.base_url.empty() && ps) np.base_url = ps->base;
        np.enabled = json_bool(b, "enabled", true);
        np.api_key = trim(json_str(b, "apiKey", ""));
        if (np.base_url.empty()) { *err = "baseUrl obrigatória"; return false; }
        std::string base = np.preset != "custom" ? np.preset : slug_id(np.name);
        id = base;
        int n = 2;
        for (;;) {
            bool dup = false;
            for (auto& p : provs_) if (p.id == id) dup = true;
            if (!dup) break;
            id = base + "-" + std::to_string(n++);
        }
        np.id = id;
        provs_.push_back(np);
        save_locked();
        *out = pjson(np);
        return true;
    }
    bool remove(const std::string& id) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto it = provs_.begin(); it != provs_.end(); ++it)
            if (it->id == id) { provs_.erase(it); save_locked(); return true; }
        return false;
    }
    json set_routing(const json& b) {
        std::lock_guard<std::mutex> lk(m_);
        std::string v;
        v = json_str(b, "chat", ""); if (!v.empty() && v.size() <= 120) routing_.chat = v;
        v = json_str(b, "code", ""); if (!v.empty() && v.size() <= 120) routing_.code = v;
        v = json_str(b, "research", ""); if (!v.empty() && v.size() <= 120) routing_.research = v;
        v = json_str(b, "vision", ""); if (!v.empty() && v.size() <= 120) routing_.vision = v;
        v = json_str(b, "fallback", ""); if (v.size() <= 120) routing_.fallback = v;   // "" = sem reserva
        save_locked();
        return routing_json();
    }
    void merge_models(const std::string& id, const std::vector<ProvModel>& found) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_) {
            if (p.id != id) continue;
            std::vector<ProvModel> merged = found;
            for (auto& nm : merged)
                for (auto& om : p.models)
                    if (om.id == nm.id) {
                        nm.fav = om.fav;
                        nm.tested = om.tested;
                        if (!om.label.empty()) nm.label = om.label;
                    }
            p.models = merged;
            save_locked();
            return;
        }
    }
    void set_fav(const std::string& id, const std::string& mid, bool fav) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_)
            if (p.id == id)
                for (auto& m : p.models)
                    if (m.id == mid) m.fav = fav;
        save_locked();
    }
    bool patch_model(const std::string& id, const std::string& mid, const json& b) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_) {
            if (p.id != id) continue;
            bool add = json_bool(b, "add", false);
            ProvModel* tgt = nullptr;
            for (auto& m : p.models) if (m.id == mid) { tgt = &m; break; }
            if (!tgt) {
                if (!add) return false;
                ProvModel nm;
                nm.id = mid;
                nm.caps = guess_caps(mid, p.preset);
                p.models.push_back(nm);
                tgt = &p.models.back();
            }
            if (b.contains("label")) tgt->label = trim(json_str(b, "label", ""));
            if (b.contains("caps") && b["caps"].is_object()) {
                tgt->caps.vision = json_bool(b["caps"], "vision", tgt->caps.vision);
                tgt->caps.tools = json_bool(b["caps"], "tools", tgt->caps.tools);
                tgt->caps.streaming = json_bool(b["caps"], "streaming", tgt->caps.streaming);
                tgt->caps.reasoning = json_bool(b["caps"], "reasoning", tgt->caps.reasoning);
            }
            save_locked();
            return true;
        }
        return false;
    }
    void set_tested(const std::string& id, const std::string& mid, bool ok, bool reasoning) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_)
            if (p.id == id)
                for (auto& m : p.models)
                    if (m.id == mid) {
                        m.tested = ok ? 1 : -1;
                        if (ok && reasoning) m.caps.reasoning = true;
                    }
        save_locked();
    }
    size_t count() { std::lock_guard<std::mutex> lk(m_); return provs_.size(); }
    json provider_out(const std::string& id) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& p : provs_)
            if (p.id == id) return pjson(p);
        return json();
    }

private:
    static json pjson(const Provider& p) {
        json ms = json::array();
        for (auto& m : p.models) ms.push_back(model_json(m));
        return json{{"id", p.id}, {"preset", p.preset}, {"name", p.name}, {"kind", p.kind},
                    {"baseUrl", p.base_url}, {"enabled", p.enabled}, {"hasKey", !p.api_key.empty()},
                    {"keyHint", mask_key(p.api_key)}, {"models", ms}};
    }
    static json presets_json() {
        json a = json::array();
        for (auto& p : PRESETS)
            a.push_back(json{{"id", p.id}, {"name", p.name}, {"kind", p.kind}, {"baseUrl", p.base},
                             {"keyUrl", p.key_url}, {"docUrl", ""}, {"keyNote", p.note}, {"think", p.think}});
        return a;
    }
    void save_locked() {
        json ps = json::array();
        for (auto& p : provs_) {
            json pj{{"id", p.id}, {"preset", p.preset}, {"name", p.name}, {"kind", p.kind},
                    {"base_url", p.base_url}, {"api_key", p.api_key}, {"enabled", p.enabled}};
            json ms = json::array();
            for (auto& m : p.models) {
                json mj{{"id", m.id}, {"label", m.label}, {"ctx", m.ctx},
                        {"caps", caps_json(m.caps)}, {"fav", m.fav}};
                if (m.tested == 1) mj["tested"] = "ok";
                else if (m.tested == -1) mj["tested"] = "fail";
                ms.push_back(mj);
            }
            pj["models"] = ms;
            ps.push_back(pj);
        }
        json j{{"version", 1}, {"providers", ps}, {"routing", routing_json()}};
        file_spit(path_, j.dump());
        ax_chmod(path_.c_str(), 0600);
    }
public:
    static ModelCaps guess_caps(const std::string& id, const std::string& preset) {
        std::string l = to_lower(id);
        ModelCaps c;
        c.streaming = true;
        c.tools = preset != "custom";
        static const std::regex vis(R"(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-4-turbo|gpt-5|o[34]-|claude-[345]|gemini-[123]|pixtral|llava|llama-[34]|vision|-vlm|-vl\b|glm-4v|glm-4\.[5-9]v|glm-5|qwen.*vl|internvl|gemma-3|kimi|mistral-(medium|large)|nemotron|molmo|phi-4)", std::regex::icase);
        c.vision = std::regex_search(l, vis);
        static const std::regex reas(R"(\bo[134]\b|o[134]-|gpt-5|gpt-oss|glm-5|glm-z|glm-4\.[5-9]|deepseek-r1|deepseek-v4|reason|thinking|-think|qwq|qwen3|kimi-k2|magistral|grok-[34]|nemotron.*r1|mistral-large|claude-(3\.7|[45])|gemini-[2-9])", std::regex::icase);
        c.reasoning = std::regex_search(l, reas);
        return c;
    }
private:
    std::string path_;
    std::vector<Provider> provs_;
    Routing routing_;
    std::mutex m_;
};
static ProviderStore* PROVS = nullptr;

// ------------------------------------------------------------------ HTTP p/ provedores (curl com a chave fora do argv)
struct StreamCtx {
    std::function<void(const std::string&, bool)> on_text;   // (pedaço, é_raciocínio)
    std::function<void(long)> on_erase;                      // AxionAI v1.0: apagar N chars do fim
    std::function<bool()> alive;                             // cliente ainda aí? /api/stop?
    bool think = false;
    std::string text, reason, model_name, err, raw;          // raw = corpo inteiro (p/ erros)
    int http = 0;
    json usage = json::object();
};

// aspas p/ arquivo de config do curl (-K)
static std::string curl_cfg_quote(const std::string& s) {
    std::string out;
    for (char c : s) {
        if (c == '"' || c == '\\') out += '\\';
        out += c;
    }
    return out;
}

// roda o curl: url + cabeçalhos num arquivo privado (-K, chmod 0600, apagado no fim) —
// a chave NUNCA vai no argv (o /proc mostra o argv de qualquer processo). Corpo por
// arquivo também. on_line: uma linha por vez; devolva false pra cancelar (mata o curl).
static bool curl_req(const std::string& url, const std::vector<std::string>& headers,
                     const std::string& body,
                     const std::function<bool(const std::string&)>& on_line,
                     int timeout_s, const std::function<bool()>& alive,
                     int* code_out, std::string* err_out, std::string* full_out) {
    if (code_out) *code_out = 0;
    if (err_out) err_out->clear();
    if (full_out) full_out->clear();
    std::string tmpd = CFG.axion_dir + "/tmp";
    ax_mkdir(tmpd.c_str(), 0700);
    std::string tag = gen_id(8);
    std::string cfgp = tmpd + "/" + tag + ".cfg";
    std::string bodyp = tmpd + "/" + tag + ".body";
    std::string errp = tmpd + "/" + tag + ".err";
    {
        std::ofstream cf(cfgp, std::ios::trunc);
        if (!cf) { if (err_out) *err_out = "não consegui criar arquivo temporário do curl"; return false; }
        cf << "url = \"" << curl_cfg_quote(url) << "\"\n";
        for (auto& h : headers) cf << "header = \"" << curl_cfg_quote(h) << "\"\n";
    }
    ax_chmod(cfgp.c_str(), 0600);
    if (!body.empty()) {
        std::ofstream bf(bodyp, std::ios::binary | std::ios::trunc);
        bf << body;
        ax_chmod(bodyp.c_str(), 0600);
    }
    std::string m = std::to_string(timeout_s);
#ifdef _WIN32
    // curl.exe NATIVO do Windows (vem no Win10+). A chave segue no -K (nunca no
    // argv — no Windows o argv aparece no Process Explorer, mesma razão).
    std::string cmdline = "curl -sS"
        + std::string(body.empty() ? "" : " -N")
        + " -m " + m + " --connect-timeout 20"
        + " -K " + win_q(cfgp)
        + (body.empty() ? "" : " --data-binary @" + win_q(bodyp))
        + " -w \"\\n__AXION_HTTP__%{http_code}\""
        + " 2> " + win_q(errp);
    AxPipe out_p, err_p;
    if (!ax_spawn_capture(cmdline, &out_p, &out_p, "")) {   // stderr vai pro arquivo
        ax_unlink(cfgp.c_str()); ax_unlink(bodyp.c_str());
        if (err_out) *err_out = "curl.exe não subiu (vem no Windows 10+)";
        return false;
    }
    int pfd0 = out_p.rd;
    int pid_fd = pfd0;
#else
    int pfd[2];
    if (::pipe(pfd) != 0) {
        ax_unlink(cfgp.c_str()); ax_unlink(bodyp.c_str());
        if (err_out) *err_out = "pipe falhou";
        return false;
    }
    pid_t pid = ::fork();
    if (pid == 0) {
        ::close(pfd[0]);
        ::dup2(pfd[1], STDOUT_FILENO);
        ::close(pfd[1]);
        int efd = ::open(errp.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0600);
        if (efd >= 0) {
            ::dup2(efd, STDERR_FILENO);
            if (efd != STDERR_FILENO) ::close(efd);
        }
        if (body.empty()) {
            ::execlp("curl", "curl", "-sS", "-m", m.c_str(), "--connect-timeout", "20",
                     "-K", cfgp.c_str(), "-w", "\n__AXION_HTTP__%{http_code}", (char*)nullptr);
        } else {
            std::string at = "@" + bodyp;
            ::execlp("curl", "curl", "-sS", "-N", "-m", m.c_str(), "--connect-timeout", "20",
                     "-K", cfgp.c_str(), "--data-binary", at.c_str(),
                     "-w", "\n__AXION_HTTP__%{http_code}", (char*)nullptr);
        }
        ::_exit(127);
    }
    ::close(pfd[1]);
    int pfd0 = pfd[0];
    int pid_ = pid;
    int pid_fd = -1; (void)pid_fd;
#endif
    bool cancelled = false;
    std::string acc;
    char buf[16384];
    auto finish_line = [&](const std::string& line) -> bool {
        size_t mk = line.find("__AXION_HTTP__");
        if (mk != std::string::npos) {
            if (code_out) *code_out = atoi(line.c_str() + mk + 14);
            if (on_line && mk > 0) on_line(line.substr(0, mk));
            return false;                              // fim da resposta: mata o curl
        }
        if (full_out) { full_out->append(line); full_out->append("\n"); }
        if (on_line) return on_line(line);
        return true;
    };
    for (;;) {
        ax_pollfd pf{pfd0, AX_POLLIN, 0};
        int pr = ax_poll(&pf, 1, 300);
        if (pr > 0) {
            int n = ax_read(pfd0, buf, sizeof buf);
            if (n <= 0) break;
            acc.append(buf, (size_t)n);
            size_t pos;
            while ((pos = acc.find('\n')) != std::string::npos) {
                std::string line = acc.substr(0, pos);
                acc.erase(0, pos + 1);
                if (!line.empty() && line.back() == '\r') line.pop_back();
                if (!finish_line(line)) { cancelled = true; break; }
            }
            if (cancelled) break;
        } else if (pr < 0) {
            break;
        }
        if (alive && !alive()) { cancelled = true; break; }
    }
    if (!cancelled && !acc.empty()) finish_line(acc);  // última linha sem \n
    ax_close(pfd0);
#ifdef _WIN32
    if (cancelled) ax_proc_kill(pid_fd);
#else
    if (cancelled) ::kill(pid_, SIGTERM);
    int st = 0;
    ::waitpid(pid_, &st, 0);
#endif
    std::string emsg = trim(file_slurp(errp));
    ax_unlink(cfgp.c_str()); ax_unlink(bodyp.c_str()); ax_unlink(errp.c_str());
    if (code_out && *code_out == 0 && !cancelled && err_out && err_out->empty())
        *err_out = emsg.empty() ? "curl sem resposta" : emsg.substr(0, 300);
    return !cancelled;
}

// mensagem de erro de um corpo de erro (JSON ou não)
static std::string gw_error_body(const std::string& raw, int code) {
    std::string msg;
    json j = json::parse(raw, nullptr, false);
    if (!j.is_discarded() && j.is_object()) {
        if (j.contains("error")) {
            const json& e = j["error"];
            if (e.is_string()) msg = e.get<std::string>();
            else if (e.is_object()) msg = e.value("message", "");
        }
        if (msg.empty()) msg = json_str(j, "message", "");
        if (msg.empty()) msg = json_str(j, "error_description", "");
    }
    if (msg.empty()) msg = trim(raw).substr(0, 200);
    return "HTTP " + std::to_string(code) + (msg.empty() ? "" : ": " + msg);
}

// separa <think>…</think> que alguns modelos mandam dentro do próprio texto
struct ThinkTag {
    std::string held;
    bool in_think = false, decided = false;
    std::vector<std::pair<std::string, bool>> feed(const std::string& piece) {
        held += piece;
        std::vector<std::pair<std::string, bool>> out;
        if (!decided) {
            std::string t = trim(held);
            if (t.empty()) return out;
            if (starts_with(t, "<think>")) { decided = true; in_think = true; held = t.substr(7); }
            else if (t.size() >= 8 || t.find('<') == std::string::npos || held.size() > 40) decided = true;
            else return out;                            // ainda pode ser o começo "<thi…"
        }
        const std::string OPEN = "<think>", CLOSE = "</think>";
        size_t pos = 0;
        while (pos < held.size()) {
            const std::string& tag = in_think ? CLOSE : OPEN;
            size_t f = held.find(tag, pos);
            if (f == std::string::npos) break;
            if (f > pos) out.push_back({held.substr(pos, f - pos), in_think});
            in_think = !in_think;
            pos = f + tag.size();
        }
        if (pos > 0) held = held.substr(pos);
        // SEM tag completo: emite o texto e segura só um sufixo que possa ser
        // o começo da próxima tag (sem isso o texto ficava preso no held até o fim)
        const std::string& hld_tag = in_think ? CLOSE : OPEN;
        if (!held.empty()) {
            for (size_t k = std::min<size_t>(held.size(), hld_tag.size() - 1); k >= 1; k--) {
                if (starts_with(hld_tag, held.substr(held.size() - k))) {
                    if (held.size() > k) out.push_back({held.substr(0, held.size() - k), in_think});
                    held = held.substr(held.size() - k);
                    return out;
                }
            }
            out.push_back({held, in_think});
            held.clear();
        }
        return out;
    }
    std::vector<std::pair<std::string, bool>> flush() {
        std::vector<std::pair<std::string, bool>> out;
        if (!held.empty()) { out.push_back({held, in_think}); held.clear(); }
        return out;
    }
};

// ------------------------------------------------------------------ AxionAI v1.0 — auto-correção
// O pensamento avançado do Axion: a IA pensa ENQUANTO escreve e, se errar, APAGA o próprio
// texto e reescreve — como uma pessoa. O marcador <axdel:N> (N = caracteres a apagar do
// fim) nunca chega ao usuário: o filtro consome e sinaliza um "erase". Suporta marcador
// quebrado entre chunks (a IA pode emitir "<ax" num chunk e "del:12>" no outro).
struct AxPiece {
    std::string text;
    long erase_n = -1;   // >= 0 → apagar N chars do fim (e ignora text)
};
struct AxDelFilter {
    std::string held;
    static const char* OPEN() { return "<axdel:"; }

    std::vector<AxPiece> feed(const std::string& piece, bool is_reason) {
        std::vector<AxPiece> out;
        if (is_reason) {   // raciocínio não usa marcador — passa direto
            if (!piece.empty()) out.push_back(AxPiece{piece});
            return out;
        }
        held += piece;
        static const std::string OPEN_S = OPEN();
        std::string clean;
        for (;;) {
            size_t p = held.find(OPEN_S);
            if (p == std::string::npos) break;
            clean += held.substr(0, p);
            size_t q = held.find('>', p + OPEN_S.size());
            if (q == std::string::npos) {
                if (held.size() - p <= 24) {   // marcador possível, incompleto: espera mais
                    held = held.substr(p);
                    if (!clean.empty()) out.push_back(AxPiece{clean});
                    return out;
                }
                clean += held.substr(p, 8);   // "<axdel:" sem '>' a valer: vira texto literal
                held = held.substr(p + 8);
                continue;
            }
            std::string digits = held.substr(p + OPEN_S.size(), q - (p + OPEN_S.size()));
            bool ok = !digits.empty() && digits.find_first_not_of("0123456789") == std::string::npos;
            if (ok) {
                // o erase sai NA HORA — a ordem importa: texto antes do marcador, erase,
                // depois o texto que o modelo reescreveu (deferred apagava no lugar errado)
                if (!clean.empty()) { out.push_back(AxPiece{clean}); clean.clear(); }
                out.push_back(AxPiece{"", atol(digits.c_str())});
                held = held.substr(q + 1);
            } else {
                clean += held.substr(p, q - p + 1);   // <axdel:x> inválido: texto literal
                held = held.substr(q + 1);
            }
        }
        // segura um sufixo que possa ser o começo de um marcador (marcador quebrado)
        for (size_t k = std::min<size_t>(held.size(), 7); k >= 1; k--) {
            if (starts_with(OPEN_S, held.substr(held.size() - k))) {
                if (held.size() > k) clean += held.substr(0, held.size() - k);
                held = held.substr(held.size() - k);
                if (!clean.empty()) out.push_back(AxPiece{clean});
                return out;
            }
        }
        // nada parecido com marcador: TUDO é texto limpo (sem isso o texto ficava
        // preso no held pra sempre e a resposta inteira sumia — bug apanhado no E2E)
        clean += held;
        held.clear();
        if (!clean.empty()) out.push_back(AxPiece{clean});
        return out;
    }
    std::vector<AxPiece> flush() {
        std::vector<AxPiece> out;
        if (!held.empty()) { out.push_back(AxPiece{held}); held.clear(); }
        return out;
    }
};

// ------------------------------------------------------------------ adapters de streaming
static bool gw_chat(const Provider& pv, const ProvModel& pm, const std::string& sys,
                    const json& msgs, const GenParams& p, StreamCtx& c) {
    c.model_name = pv.name + " · " + pm.id;
    std::string base = trim(pv.base_url);
    while (!base.empty() && base.back() == '/') base.pop_back();
    if (base.empty()) { c.err = pv.name + ": baseUrl vazia"; return false; }
    if (pv.api_key.empty()) { c.err = pv.name + ": sem chave cadastrada"; return false; }

    // mensagens comuns (conteúdo truncado)
    json chat = json::array();
    for (auto& m : msgs) {
        std::string role = json_str(m, "role", "user");
        std::string content = json_str(m, "content", "");
        chat.push_back(json{{"role", role}, {"content", content.substr(0, 6000)}});
    }
    std::function<bool(const std::string&)> handle;
    std::vector<std::string> headers;
    std::string url;
    json body;
    bool think_split = false;
    // AxionAI v1.0: o texto da mensagem passa pelo filtro de auto-correção —
    // <axdel:N> apaga N caracteres do fim do que a IA já escreveu (pensa ESCREVENDO:
    // errou → apaga → reescreve, como uma pessoa). O marcador nunca vira texto.
    AxDelFilter axdel;
    // saída real: acumula em c.text/c.reason E repassa ao chamador (SSE). Texto passa pelo
    // filtro AxionAI (<axdel:N> vira evento erase; o marcador não vira texto)
    std::function<void(const std::string&)> emit_clean = [&](const std::string& t) {
        if (t.empty()) return;
        c.text += t;
        if (c.on_text) c.on_text(t, false);
    };
    std::function<void(const std::string&, bool)> out = [&](const std::string& piece, bool is_reason) {
        if (piece.empty()) return;
        if (is_reason) {
            c.reason += piece;
            if (c.on_text) c.on_text(piece, true);
            return;
        }
        for (auto& ax : axdel.feed(piece, false)) {
            if (ax.erase_n >= 0) {
                long n = std::min<long>(ax.erase_n, (long)c.text.size());
                if (n > 0) {
                    c.text.erase(c.text.size() - (size_t)n);
                    if (c.on_erase) c.on_erase(n);
                }
                continue;
            }
            emit_clean(ax.text);
        }
    };
    // solta o que o filtro AxionAI segurou (sufixo de possível marcador no fim da resposta)
    std::function<void()> flush_axdel = [&]() {
        for (auto& ax : axdel.flush()) {
            if (ax.erase_n >= 0) {
                long n = std::min<long>(ax.erase_n, (long)c.text.size());
                if (n > 0) {
                    c.text.erase(c.text.size() - (size_t)n);
                    if (c.on_erase) c.on_erase(n);
                }
            } else
                emit_clean(ax.text);
        }
    };
    auto emit = [&](const std::string& piece, bool is_reason) { out(piece, is_reason); };
    ThinkTag splitter;
    // escopo da FUNÇÃO (não do branch): o handle roda depois que o branch acaba —
    // capturar variável local de branch por referência dava use-after-scope → segfault
    auto emit_split = [&](const std::string& piece) {
        for (auto& pr : splitter.feed(piece)) out(pr.first, pr.second);
    };
    std::function<bool(const std::string&)> parse_chunk;   // só p/ openai-compatible

    if (pv.kind == "anthropic") {
        std::string b2 = base;
        if (ends_with(b2, "/v1")) b2 = b2.substr(0, b2.size() - 3);
        url = b2 + "/v1/messages";
        headers = {"content-type: application/json", "x-api-key: " + pv.api_key,
                   "anthropic-version: 2026-10-21"};
        std::string sys_txt;
        json am = json::array();
        for (auto& m : chat) {
            if (m["role"] == "system") { sys_txt += sys_txt.empty() ? "" : "\n\n"; sys_txt += m["content"].get<std::string>(); continue; }
            if (!am.empty() && am.back()["role"] == m["role"])
                am.back()["content"] = am.back()["content"].get<std::string>() + "\n\n" + m["content"].get<std::string>();
            else am.push_back(m);
        }
        if (am.empty() || am[0]["role"] != "user")
            am.insert(am.begin(), json{{"role", "user"}, {"content", "(continue)"}});
        body = {{"model", pm.id}, {"max_tokens", p.max_tokens}, {"messages", am}, {"stream", true}};
        if (!sys_txt.empty()) body["system"] = sys_txt;
        if (c.think) {                                  // thinking exige orçamento ≥1024 < max_tokens
            int budget = std::max(1024, p.max_tokens / 2);
            if (p.effort == "low") budget = 2048;
            else if (p.effort == "high") budget = 12288;
            else if (p.effort == "medium") budget = 6144;
            budget = std::min(budget, 32768);
            body["thinking"] = {{"type", "enabled"}, {"budget_tokens", budget}};
            body["max_tokens"] = budget + p.max_tokens;
            if (!p.effort.empty()) body["output_config"] = {{"effort", p.effort}};
        } else {
            body["temperature"] = p.temp;
        }
        handle = [&](const std::string& line) -> bool {
            if (!starts_with(line, "data:")) return c.alive ? c.alive() : true;
            std::string data = trim(line.substr(5));
            if (data.empty()) return true;
            json j = json::parse(data, nullptr, false);
            if (j.is_discarded() || !j.is_object()) return true;
            std::string ty = json_str(j, "type", "");
            if (ty == "content_block_delta") {
                const json* d = j.contains("delta") ? &j["delta"] : nullptr;
                if (d && d->is_object()) {
                    std::string dt = json_str(*d, "type", "");
                    if (dt == "text_delta") emit(d->value("text", ""), false);
                    else if (dt == "thinking_delta") emit(d->value("thinking", ""), true);
                }
            } else if (ty == "message_start" && j.contains("message") && j["message"].is_object()) {
                const json& u = j["message"];
                if (u.contains("usage") && u["usage"].is_object())
                    c.usage["prompt"] = json_int(u["usage"], "input_tokens", 0);
                if (u.contains("model") && u["model"].is_string())
                    c.model_name = pv.name + " · " + u["model"].get<std::string>();
            } else if (ty == "message_delta" && j.contains("usage") && j["usage"].is_object()) {
                c.usage["generated"] = json_int(j["usage"], "output_tokens", 0);
            } else if (ty == "error") {
                std::string msg = j.contains("error") && j["error"].is_object() ? json_str(j["error"], "message", "") : "";
                c.err = pv.name + ": " + scrub_key(msg.empty() ? "erro desconhecido" : msg, pv.api_key);
                return false;
            } else if (ty == "message_stop") {
                c.http = 200;
                return false;
            }
            return c.alive ? c.alive() : true;
        };
    } else if (pv.kind == "gemini") {
        url = base + "/models/" + pm.id + ":streamGenerateContent?alt=sse";
        headers = {"content-type: application/json", "x-goog-api-key: " + pv.api_key};
        std::string sys_txt;
        json contents = json::array();
        for (auto& m : chat) {
            if (m["role"] == "system") { sys_txt += sys_txt.empty() ? "" : "\n\n"; sys_txt += m["content"].get<std::string>(); continue; }
            contents.push_back(json{{"role", m["role"] == "assistant" ? "model" : "user"},
                                    {"parts", json::array({{{"text", m["content"]}}})}});
        }
        // vision: as imagens anexam à ÚLTIMA mensagem do usuário (inline_data, base64)
        if (!p.imgs.empty())
            for (auto it = contents.rbegin(); it != contents.rend(); ++it)
                if (it->value("role", "") == "user") {
                    for (auto& im : p.imgs)
                        (*it)["parts"].push_back(json{{"inline_data", {{"mime_type", im.first}, {"data", im.second}}}});
                    break;
                }
        json gen = {{"temperature", p.temp}, {"maxOutputTokens", p.max_tokens + (c.think ? 1024 : 0)}};
        if (c.think && !p.effort.empty()) {
            std::string lvl = p.effort == "low" ? "LOW" : p.effort == "high" ? "HIGH" : "MEDIUM";
            gen["thinkingConfig"] = {{"thinkingLevel", lvl}, {"includeThoughts", true}};
        } else if (c.think) gen["thinkingConfig"] = {{"includeThoughts", true}};
        else gen["thinkingConfig"] = {{"thinkingBudget", 0}};   // NoThinking REAL (2.5+/3.x: zero pensamento)
        body = {{"contents", contents}, {"generationConfig", gen}};
        if (!sys_txt.empty()) body["systemInstruction"] = {{"parts", json::array({{{"text", sys_txt}}})}};
        handle = [&](const std::string& line) -> bool {
            if (!starts_with(line, "data:")) return c.alive ? c.alive() : true;
            std::string data = trim(line.substr(5));
            if (data.empty()) return true;
            json j = json::parse(data, nullptr, false);
            if (j.is_discarded() || !j.is_object()) return true;
            if (j.contains("error")) {
                std::string msg = j["error"].is_object() ? json_str(j["error"], "message", "") : json_str(j, "error", "");
                c.err = pv.name + ": " + scrub_key(msg.empty() ? "erro" : msg, pv.api_key);
                return false;
            }
            if (j.contains("usageMetadata") && j["usageMetadata"].is_object()) {
                const json& u = j["usageMetadata"];
                c.usage["prompt"] = json_int(u, "promptTokenCount", 0);
                c.usage["generated"] = json_int(u, "candidatesTokenCount", 0);
            }
            if (j.contains("modelVersion") && j["modelVersion"].is_string())
                c.model_name = pv.name + " · " + j["modelVersion"].get<std::string>();
            if (j.contains("promptFeedback") && j["promptFeedback"].is_object() &&
                j["promptFeedback"].contains("blockReason"))
                c.err = pv.name + ": pedido bloqueado (" + json_str(j["promptFeedback"], "blockReason", "?") + ")";
            if (j.contains("candidates") && !j["candidates"].empty() && j["candidates"][0].is_object()) {
                const json& cand = j["candidates"][0];
                if (cand.contains("content") && cand["content"].is_object() && cand["content"].contains("parts"))
                    for (auto& part : cand["content"]["parts"]) {
                        if (!part.is_object()) continue;
                        std::string t = json_str(part, "text", "");
                        if (t.empty()) continue;
                        emit(t, part.value("thought", false) == true);
                    }
            }
            return c.alive ? c.alive() : true;
        };
    } else if (pv.kind == "openai-responses") {
        url = base + "/responses";
        headers = {"content-type: application/json", "Authorization: Bearer " + pv.api_key};
        json input = json::array();
        for (auto& m : chat)
            if (m["role"] != "system") input.push_back(m);
        body = {{"model", pm.id}, {"input", input}, {"stream", true}, {"store", false},
                {"max_output_tokens", p.max_tokens + (c.think ? 1024 : 0)}};
        if (!sys.empty()) body["instructions"] = sys;
        if (c.think) body["reasoning"] = {{"effort", p.effort.empty() ? "medium" : p.effort}, {"summary", "auto"}};
        else body["temperature"] = p.temp;
        handle = [&](const std::string& line) -> bool {
            if (!starts_with(line, "data:")) return c.alive ? c.alive() : true;
            std::string data = trim(line.substr(5));
            if (data.empty() || data == "[DONE]") return true;
            json j = json::parse(data, nullptr, false);
            if (j.is_discarded() || !j.is_object()) return true;
            std::string ty = json_str(j, "type", "");
            if (ty == "response.output_text.delta") emit(json_str(j, "delta", ""), false);
            else if (ty == "response.reasoning_summary_text.delta") emit(json_str(j, "delta", ""), true);
            else if (ty == "response.completed" && j.contains("response") && j["response"].is_object()) {
                const json& r = j["response"];
                if (r.contains("usage") && r["usage"].is_object()) {
                    const json& u = r["usage"];
                    c.usage["prompt"] = json_int(u, "input_tokens", 0);
                    c.usage["generated"] = json_int(u, "output_tokens", 0);
                }
                if (r.contains("model") && r["model"].is_string())
                    c.model_name = pv.name + " · " + r["model"].get<std::string>();
                c.http = 200;
                return false;
            } else if (ty == "response.failed") {
                std::string msg;
                if (j.contains("response") && j["response"].is_object() && j["response"].contains("error") && j["response"]["error"].is_object())
                    msg = json_str(j["response"]["error"], "message", "");
                c.err = pv.name + ": " + scrub_key(msg.empty() ? "resposta falhou" : msg, pv.api_key);
                return false;
            } else if (ty == "error") {
                c.err = pv.name + ": " + scrub_key(json_str(j, "message", "erro"), pv.api_key);
                return false;
            }
            return c.alive ? c.alive() : true;
        };
    } else {
        // OpenAI-compatible (nim, zai, openrouter, together, fireworks, deepseek, mistral, groq, custom)
        // vision: a ÚLTIMA mensagem do usuário vira partes (texto + image_url data:) quando há imagens
        if (!p.imgs.empty())
            for (auto it = chat.rbegin(); it != chat.rend(); ++it)
                if (it->value("role", "") == "user") {
                    json parts = json::array();
                    parts.push_back(json{{"type", "text"}, {"text", (*it)["content"].get<std::string>()}});
                    for (auto& im : p.imgs)
                        parts.push_back(json{{"type", "image_url"},
                                             {"image_url", json{{"url", "data:" + im.first + ";base64," + im.second}}}});
                    (*it)["content"] = parts;
                    break;
                }
        url = base + "/chat/completions";
        headers = {"content-type: application/json", "Authorization: Bearer " + pv.api_key};
        body = {{"model", pm.id}, {"messages", chat}, {"stream", true},
                {"temperature", p.temp}, {"max_tokens", p.max_tokens}};
        if (c.think) {
            if (pv.preset == "zai") {
                body["thinking"] = {{"type", "enabled"}};
                if (!p.effort.empty()) body["reasoning_effort"] = p.effort == "medium" ? "high" : p.effort;
            } else if (pv.preset == "nim") {
                body["chat_template_kwargs"] = {{"thinking", true}};
                if (!p.effort.empty()) body["reasoning_effort"] = p.effort;
            } else if (pv.preset == "openrouter") {
                body["reasoning"] = p.effort.empty() ? json{{"enabled", true}} : json{{"effort", p.effort}};
            } else if (pv.preset == "deepseek") {
                body["thinking"] = {{"type", "enabled"}};
                if (!p.effort.empty()) body["reasoning"] = {{"effort", p.effort == "medium" ? "high" : p.effort}};
            } else if (!p.effort.empty()) {
                body["reasoning_effort"] = p.effort;
            }
        } else if (pv.preset == "zai") {
            body["thinking"] = {{"type", "disabled"}};   // GLM 5.x raciocina por padrão
        } else if (pv.preset == "nim") {
            body["chat_template_kwargs"] = {{"thinking", false}};   // NoThinking REAL no NIM
        } else if (pv.preset == "openrouter") {
            body["reasoning"] = {{"enabled", false}};               // NoThinking REAL no OpenRouter
        }
        think_split = true;
        parse_chunk = [&](const std::string& data) -> bool {
            if (data == "[DONE]") { c.http = 200; return false; }
            if (data.empty()) return true;
            json j = json::parse(data, nullptr, false);
            if (j.is_discarded() || !j.is_object()) return true;
            if (j.contains("error")) {
                const json& e = j["error"];
                std::string msg = e.is_string() ? e.get<std::string>() : e.is_object() ? json_str(e, "message", "") : "";
                c.err = pv.name + ": " + scrub_key(msg.empty() ? "erro" : msg, pv.api_key);
                return false;
            }
            if (j.contains("usage") && j["usage"].is_object()) {
                const json& u = j["usage"];
                c.usage["prompt"] = json_int(u, "prompt_tokens", 0);
                c.usage["generated"] = json_int(u, "completion_tokens", 0);
            }
            if (j.contains("model") && j["model"].is_string())
                c.model_name = pv.name + " · " + j["model"].get<std::string>();
            if (j.contains("choices") && !j["choices"].empty() && j["choices"][0].is_object()) {
                const json& ch = j["choices"][0];
                const json* d = nullptr;
                if (ch.contains("delta") && ch["delta"].is_object()) d = &ch["delta"];
                else if (ch.contains("message") && ch["message"].is_object()) d = &ch["message"];
                if (d) {
                    std::string r;
                    if (d->contains("reasoning_content") && (*d)["reasoning_content"].is_string())
                        r = (*d)["reasoning_content"].get<std::string>();
                    else if (d->contains("reasoning") && (*d)["reasoning"].is_string())
                        r = (*d)["reasoning"].get<std::string>();
                    else if (d->contains("reasoning_details") && (*d)["reasoning_details"].is_array())
                        for (auto& x : (*d)["reasoning_details"]) {
                            if (!x.is_object()) continue;
                            if (x.contains("text") && x["text"].is_string()) r += x["text"].get<std::string>();
                            else if (x.contains("summary") && x["summary"].is_string()) r += x["summary"].get<std::string>();
                        }
                    if (!r.empty()) out(r, true);
                    if (d->contains("content")) {
                        const json& ct = (*d)["content"];
                        std::string t;
                        if (ct.is_string()) t = ct.get<std::string>();
                        else if (ct.is_array())
                            for (auto& x : ct)
                                if (x.is_object() && x.contains("text") && x["text"].is_string())
                                    t += x["text"].get<std::string>();
                        if (!t.empty()) emit_split(t);
                    }
                }
            }
            return c.alive ? c.alive() : true;
        };
        handle = [&](const std::string& line) -> bool {
            if (!starts_with(line, "data:")) return c.alive ? c.alive() : true;
            return parse_chunk(trim(line.substr(5)));
        };
    }

    if (url.empty() || body.is_null()) { c.err = pv.name + ": adapter não configurado (kind='" + pv.kind + "')"; return false; }

    if (think_split) {
        // tenta com stream_options (usage no fim); HTTP 400 → reenvia sem os extras
        for (int attempt = 0; attempt < 2; attempt++) {
            json bd = body;
            if (attempt == 0) bd["stream_options"] = {{"include_usage", true}};
            else { bd.erase("stream_options"); bd.erase("thinking"); bd.erase("chat_template_kwargs"); bd.erase("reasoning"); }
            c.http = 0;
            c.err.clear();
            c.raw.clear();
            c.text.clear();
            c.reason.clear();
            axdel = AxDelFilter();
            curl_req(url, headers, bd.dump(), handle, 240, c.alive, &c.http, nullptr, &c.raw);
            if (c.http != 400 || attempt == 1) break;
        }
        for (auto& pr : splitter.flush()) out(pr.first, pr.second);
        flush_axdel();
    } else if (pv.kind == "gemini") {
        // thinkingConfig (NoThinking/thinking) → HTTP 400 em modelo velho? reenvia sem ele
        for (int attempt = 0; attempt < 2; attempt++) {
            json bd = body;
            if (attempt == 1 && bd.contains("generationConfig") && bd["generationConfig"].is_object())
                bd["generationConfig"].erase("thinkingConfig");
            c.http = 0;
            c.err.clear();
            c.raw.clear();
            c.text.clear();
            c.reason.clear();
            axdel = AxDelFilter();
            curl_req(url, headers, bd.dump(), handle, 240, c.alive, &c.http, nullptr, &c.raw);
            if (c.http != 400 || attempt == 1) break;
        }
        flush_axdel();
    } else {
        c.http = 0;
        curl_req(url, headers, body.dump(), handle, 240, c.alive, &c.http, nullptr, &c.raw);
        flush_axdel();
    }

    if (c.http >= 400) {
        if (c.err.empty()) c.err = pv.name + ": " + gw_error_body(c.raw, c.http);
        return false;
    }
    if (c.http == 0) {
        if (c.err.empty()) c.err = pv.name + ": sem resposta (rede ou timeout)";
        return false;
    }
    if (!c.err.empty()) return false;
    return true;
}


// ------------------------------------------------------------------ descoberta de modelos
// modelos que não são chat (embeddings, áudio, imagem...) ficam fora da lista
static const std::regex NON_CHAT_RE(R"(embed|whisper|tts|audio|realtime|rerank|moderation|dall-e|transcri|speech|sora|veo|imagen|guard|diffusion|clip|-bge-|-e5-|voyage|colbert|svg|codestral-embed)", std::regex::icase);

static bool gw_discover(const Provider& pv, std::vector<ProvModel>& out, std::string* err, int* ms) {
    double t0 = now_ts();
    std::string base = trim(pv.base_url);
    while (!base.empty() && base.back() == '/') base.pop_back();
    if (base.empty()) { if (err) *err = "baseUrl vazia"; return false; }
    if (pv.api_key.empty()) { if (err) *err = "sem chave cadastrada"; return false; }
    std::string url;
    std::vector<std::string> headers = {"content-type: application/json"};
    if (pv.kind == "gemini") {
        url = base + "/models?pageSize=200";
        headers.push_back("x-goog-api-key: " + pv.api_key);
    } else if (pv.kind == "anthropic") {
        std::string b2 = base;
        if (ends_with(b2, "/v1")) b2 = b2.substr(0, b2.size() - 3);
        url = b2 + "/v1/models?limit=100";
        headers.push_back("x-api-key: " + pv.api_key);
        headers.push_back("anthropic-version: 2026-10-21");
    } else {
        url = base + "/models";
        headers.push_back("Authorization: Bearer " + pv.api_key);
    }
    int code = 0;
    std::string raw, cerr_;
    curl_req(url, headers, "", nullptr, 25, nullptr, &code, &cerr_, &raw);
    if (ms) *ms = (int)((now_ts() - t0) * 1000);
    if (code == 0) { if (err) *err = "sem resposta do provedor" + (cerr_.empty() ? "" : ": " + cerr_.substr(0, 200)); return false; }
    if (code == 401 || code == 403) { if (err) *err = "chave recusada (HTTP " + std::to_string(code) + ")"; return false; }
    if (code < 200 || code >= 300) { if (err) *err = gw_error_body(raw, code); return false; }
    json j = json::parse(raw, nullptr, false);
    if (j.is_discarded() || !j.is_object()) { if (err) *err = "resposta não é JSON"; return false; }
    std::unordered_set<std::string> seen;
    auto push = [&](const std::string& id, const std::string& label, int ctx, const ModelCaps& caps) {
        if (id.empty() || seen.count(id)) return;
        if (std::regex_search(to_lower(id), NON_CHAT_RE)) return;
        seen.insert(id);
        ProvModel pm;
        pm.id = id;
        pm.label = label.substr(0, 80);
        pm.ctx = ctx;
        pm.caps = caps;
        out.push_back(pm);
    };
    if (pv.kind == "gemini" && j.contains("models") && j["models"].is_array()) {
        for (auto& m : j["models"]) {
            if (!m.is_object()) continue;
            std::string name = json_str(m, "name", "");
            if (starts_with(name, "models/")) name = name.substr(7);
            bool ok_method = false;
            if (m.contains("supportedGenerationMethods") && m["supportedGenerationMethods"].is_array())
                for (auto& x : m["supportedGenerationMethods"])
                    if (x.is_string() && x.get<std::string>() == "generateContent") ok_method = true;
            if (!ok_method) continue;
            push(name, json_str(m, "displayName", ""), json_int(m, "inputTokenLimit", 0),
                 ProviderStore::guess_caps(name, pv.preset));
        }
    } else if (pv.kind == "anthropic" && j.contains("data") && j["data"].is_array()) {
        for (auto& m : j["data"]) {
            if (!m.is_object()) continue;
            std::string id = json_str(m, "id", "");
            push(id, json_str(m, "display_name", ""), 0, ProviderStore::guess_caps(id, pv.preset));
        }
    } else if (j.contains("data") && j["data"].is_array()) {
        for (auto& m : j["data"]) {
            if (!m.is_object()) continue;
            std::string id = json_str(m, "id", "");
            ModelCaps caps = ProviderStore::guess_caps(id, pv.preset);
            int ctx = json_int(m, "context_length", 0);
            if (ctx == 0) ctx = json_int(m, "max_model_len", 0);
            if (m.contains("architecture") && m["architecture"].is_object() &&
                m["architecture"].contains("input_modalities") && m["architecture"]["input_modalities"].is_array())
                for (auto& x : m["architecture"]["input_modalities"])
                    if (x.is_string() && x.get<std::string>() == "image") caps.vision = true;
            if (m.contains("supported_parameters") && m["supported_parameters"].is_array())
                for (auto& x : m["supported_parameters"])
                    if (x.is_string() && x.get<std::string>() == "tools") caps.tools = true;
            push(id, "", ctx, caps);
        }
    }
    if (out.empty()) { if (err) *err = "nenhum modelo de chat na lista"; return false; }
    return true;
}

// ping real: "Responda apenas com a palavra: pong" — devolve o que veio (e se houve raciocínio)
static bool gw_ping(const Provider& pv, const ProvModel& pm, StreamCtx& c, int* ms) {
    json msgs = json::array({json{{"role", "user"}, {"content", "Responda apenas com a palavra: pong"}}});
    GenParams p;
    p.temp = 0.1f;
    p.max_tokens = 64;
    c.think = pv.kind != "anthropic";   // thinking no anthropic custa ≥1024 tokens por chamada
    double t0 = now_ts();
    bool ok = gw_chat(pv, pm, "", msgs, p, c);
    if (ms) *ms = (int)((now_ts() - t0) * 1000);
    return ok;
}

// ------------------------------------------------------------------ busca 2.0
// decide → busca (Bing RSS → Bing HTML → DDG → Wikipedia) → lê páginas → ranqueia trechos
// → contexto numerado [n] no system prompt. A pergunta do usuário NUNCA é substituída —
// era isso que fazia o modelo responder com o dump cru da busca.
struct Research {
    static const std::regex& explicit_re() {
        static const std::regex e(
            R"((pesquis\w+|procur\w+|busqu\w+|google\w*)\s+(na\s+|no\s+|em\s+|pra\s+|para\s+)?(internet|web|online|net|google|bing|rede)|busca\s+web|pesquisa\s+web|pesquise|procure|busque|no\s+google|na\s+internet|na\s+web)",
            std::regex::icase);
        return e;
    }

    static bool vague_question(const std::string& t) {
        // pergunta sem conteúdo próprio ("oq é isso", "e aí, qual?") — não vale busca
        static const std::vector<std::string> STOP = {
            "o","a","os","as","um","uma","de","da","do","das","dos","em","no","na","nos","nas",
            "por","para","pra","com","sem","que","e","ou","é","sao","foi","era","isso","isto",
            "esse","essa","este","esta","aquilo","aquele","aquela","ele","ela","meu","minha",
            "qual","quais","quem","quando","onde","como","porque","por","oq","q","ai","aí",
            "vc","voce","você","tu","the","of","is","this","that","it"};
        int content = 0;
        bool inw = false;
        std::string cur;
        for (char ch : t + " ") {
            bool al = std::isalnum((unsigned char)ch) || (unsigned char)ch >= 0x80;
            if (al && !inw) { cur.clear(); inw = true; }
            if (al) cur.push_back((char)std::tolower((unsigned char)ch));
            if (!al && inw) {
                bool stop = false;
                for (auto& s : STOP) if (cur == s) { stop = true; break; }
                if (!stop) content++;
                inw = false;
            }
        }
        return content < 2;   // "oq é isso" → 0 palavras de conteúdo → vaga
    }

    static bool should_search(const std::string& q, bool web_on) {
        std::string t = to_lower(trim(q));
        if (std::regex_search(t, explicit_re())) return true;   // pedido explícito sempre busca
        if (!web_on) return false;
        if (t.size() < 14) return false;
        int words = 0;
        bool inw = false;
        for (char ch : t) {
            bool al = std::isalnum((unsigned char)ch) || (unsigned char)ch >= 0x80;
            if (al && !inw) words++;
            inw = al;
        }
        if (words < 4) return false;
        static const std::regex question(
            R"(^((o\s+)?que\s+(e|foi|significa|aconteceu|sao|sao\s+os|são)|qual|quais|quem|quando|onde|como|por\s*que|porque|quanto|quantos|quantas|existe|e\s+verdade|me\s+(explica|ensin|diga|conta)|voce\s+sabe|você\s+sabe|ha\s+|há\s+)|\?)",
            std::regex::icase);
        static const std::regex fresh(
            R"((hoje|agora|atual\w*|recente\w*|ultim[oa]s?\b|últim[oa]s?\b|nov[oa]s?\b|lancament\w*|lançament\w*|preco|preço|custa|cotacao|cotação|versao|versão|chegou|noticia|notícia|placar|clima|eleicao|eleição|salario|salário|minimo|mínimo|20(2[4-9]|3[0-9])))",
            std::regex::icase);
        static const std::regex know(
            R"((receita|ingredientes|como\s+(fazer|preparar|cozinhar|assar|jogar|instalar|configurar|criar|funciona)|tutorial|passo\s+a\s+passo|significado|curiosidade|historia|história|biografia|diferenca|diferença|vale\s+a\s+pena|resumo|resenha))",
            std::regex::icase);
        // pergunta genérica: exige conteúdo de verdade ("oq é isso" não vira busca)
        if (std::regex_search(t, question)) return !vague_question(t);
        return std::regex_search(t, fresh) || std::regex_search(t, know);
    }

    static std::string clean_query(const std::string& msg) {
        std::string q = to_lower(trim(msg));
        static const std::vector<std::string> PRE = {
            "pesquise na internet", "pesquise na web", "pesquise no google", "pesquise pra mim",
            "pesquise para mim", "pesquise sobre", "pesquisa na internet", "pesquisa sobre",
            "pesquise", "procure na internet", "procure na web", "procure no google", "procure",
            "busque na internet", "busque no google", "busque", "busca na internet",
            "faz uma busca", "faz uma pesquisa", "faca uma busca", "faça uma busca",
            "faça uma pesquisa", "no google", "na internet", "na web", "pra mim", "para mim",
        };
        for (auto& pre : PRE) q = replace_all(q, pre, " ");
        q = std::regex_replace(q, std::regex(R"([:!?;.,]+)"), " ");
        q = std::regex_replace(q, std::regex(R"(\s+)"), " ");
        q = trim(q).substr(0, 120);
        // sobrou só palavra vazia ("me conta uma piada" → "me")? usa a msg inteira
        if (vague_question(q)) q = trim(msg).substr(0, 120);
        return q;
    }

    // Bing RSS → Bing HTML → DDG → Wikipedia
    static json search(const std::string& q, int k) {
        json out = json::array();
        auto add = [&](const std::string& title, const std::string& url, const std::string& snip) {
            std::string u = trim(url);
            if (!starts_with(u, "http")) return;
            for (auto& r : out)
                if (r.value("url", "") == u) return;
            out.push_back(json{{"title", utf8_sanitize(html_unescape(title)).substr(0, 140)},
                               {"url", u},
                               {"snippet", utf8_sanitize(html_unescape(snip)).substr(0, 300)}});
        };
        // 1) Bing RSS (XML estável, sem bot-check)
        std::string rss = WebClient::get("www.bing.com", "/search?q=" + url_encode(q) + "&format=rss&setlang=pt", 14);
        if (!rss.empty()) {
            std::regex it_re(R"(<item>[\s\S]*?</item>)");
            std::regex ti_re(R"(<title>([\s\S]*?)</title>)"), li_re(R"(<link>([\s\S]*?)</link>)"), de_re(R"(<description>([\s\S]*?)</description>)");
            for (std::sregex_iterator it(rss.begin(), rss.end(), it_re), end;
                 it != end && (int)out.size() < k; ++it) {
                std::string blk = it->str();
                std::smatch mt, ml, md;
                std::string title, link, desc;
                if (std::regex_search(blk, mt, ti_re)) title = trim(mt.str(1));
                if (std::regex_search(blk, ml, li_re)) link = trim(ml.str(1));
                if (std::regex_search(blk, md, de_re)) desc = trim(md.str(1));
                if (!title.empty()) add(WebClient::strip_tags(title), link, WebClient::strip_tags(desc));
            }
        }
        // 2) Bing HTML (b_algo) — funciona em IP residencial
        if ((int)out.size() < k) {
            std::string html = WebClient::get("www.bing.com", "/search?q=" + url_encode(q) + "&setlang=pt", 15);
            if (!html.empty()) {
                std::regex re_li(R"(<li class="b_algo".*?</li>)", std::regex::multiline);
                std::regex re_a(R"RE(<h2[^>]*><a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)</a></h2>)RE", std::regex::multiline);
                std::regex re_p(R"(<p class="b_lineclamp[^"]*"[^>]*>([\s\S]*?)</p>)", std::regex::multiline);
                for (std::sregex_iterator it(html.begin(), html.end(), re_li), end;
                     it != end && (int)out.size() < k; ++it) {
                    std::string block = it->str();
                    std::smatch ma, mp;
                    if (!std::regex_search(block, ma, re_a)) continue;
                    std::string url = ma.str(1), title = WebClient::strip_tags(ma.str(2));
                    url = replace_all(url, "&amp;", "&");
                    std::smatch mu;
                    if (std::regex_search(url, mu, std::regex(R"([?&]u=a1([A-Za-z0-9_-]+))"))) {
                        std::string dec = WebClient::b64url_decode(mu.str(1));
                        if (starts_with(dec, "http")) url = dec;
                    }
                    std::string snip;
                    if (std::regex_search(block, mp, re_p)) snip = WebClient::strip_tags(mp.str(1));
                    if (!title.empty()) add(title, url, snip);
                }
            }
        }
        // 3) DuckDuckGo html
        if ((int)out.size() < k) {
            std::string html = WebClient::get("html.duckduckgo.com", "/html/?q=" + url_encode(q), 12);
            if (!html.empty()) {
                std::regex re_a(R"re(<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)</a>)re");
                for (std::sregex_iterator it(html.begin(), html.end(), re_a), end;
                     it != end && (int)out.size() < k; ++it) {
                    std::string href = it->str(1), title = WebClient::strip_tags(it->str(2));
                    std::smatch mu;
                    if (std::regex_search(href, mu, std::regex(R"(uddg=([^&"]+))")))
                        href = url_decode(mu.str(1));
                    if (!title.empty()) add(title, href, "");
                }
            }
        }
        // 4) Wikipedia pt + en (sempre aberta, sem bot-check)
        for (const char* host : {"pt.wikipedia.org", "en.wikipedia.org"}) {
            if ((int)out.size() >= k) break;
            std::string wiki = WebClient::get(host,
                "/w/api.php?action=query&list=search&srlimit=4&format=json&srsearch=" + url_encode(q), 12);
            if (wiki.empty()) continue;
            json wj = json::parse(wiki, nullptr, false);
            if (wj.is_discarded() || !wj.is_object()) continue;
            try {
                for (auto& r : wj["query"]["search"]) {
                    if ((int)out.size() >= k) break;
                    std::string title = r.value("title", "");
                    std::string snip = WebClient::strip_tags(r.value("snippet", ""));
                    add(title, std::string("https://") + host + "/wiki/" +
                               url_encode(replace_all(title, " ", "_")), snip);
                }
            } catch (...) {}
        }
        return out;
    }

    // HTML → texto corrido. Varredura MANUAL (sem std::regex pesado: o `[\s\S]*?`
    // do libstdc++ recursa por caractere e estoura a pilha em páginas grandes!)
    static std::string extract_main_text(const std::string& html) {
        std::string h = html.size() > 900000 ? html.substr(0, 900000) : html;
        // prefere o bloco <article>/<main> quando existe
        {
            size_t a = h.find("<article");
            size_t m = h.find("<main");
            size_t p = (a != std::string::npos && (m == std::string::npos || a <= m)) ? a : m;
            if (p != std::string::npos) {
                size_t q = h.find(p == a ? "</article" : "</main", p + 8);
                if (q != std::string::npos && q - p > 1500) h = h.substr(p, q - p);
            }
        }
        static const char* KILL[] = {"script", "style", "noscript", "svg", "header", "footer",
                                     "nav", "aside", "form", "iframe", "button", "select", "label"};
        static const char* NL[] = {"p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr",
                                   "section", "article", "blockquote", "pre", "dd", "dt",
                                   "figcaption", "table", "ul", "ol", "title", "head"};
        std::string txt;
        txt.reserve(h.size() / 2);
        size_t i = 0;
        while (i < h.size()) {
            if (h.compare(i, 4, "<!--") == 0) {
                size_t e = h.find("-->", i + 4);
                if (e == std::string::npos) break;
                i = e + 3;
                continue;
            }
            if (h[i] != '<') { txt += h[i]; i++; continue; }
            // nome da tag
            size_t s = i + 1;
            bool closing = s < h.size() && h[s] == '/';
            if (closing) s++;
            size_t e = s;
            while (e < h.size() && (std::isalnum((unsigned char)h[e]) || h[e] == '-' || h[e] == ':')) e++;
            std::string name = to_lower(h.substr(s, e - s));
            // fim da tag ( '>' fora de aspas, teto de 1000 chars)
            size_t gt = i;
            {
                bool q1 = false, q2 = false;
                size_t lim = std::min(h.size(), i + 1000);
                for (size_t k = i; k < lim; k++) {
                    char c = h[k];
                    if (c == '"') q1 = !q1;
                    else if (c == '\'') q2 = !q2;
                    else if (c == '>' && !q1 && !q2) { gt = k; break; }
                }
                if (gt == i && h[i] != '>') { txt += h[i]; i++; continue; }   // tag sem fim
            }
            bool kill = false;
            for (const char* k : KILL) if (name == k) { kill = true; break; }
            if (kill && !closing) {
                std::string closer = "</" + name;
                size_t ce = h.find(closer, gt + 1);
                if (ce == std::string::npos) break;
                size_t cgt = h.find('>', ce);
                i = (cgt == std::string::npos) ? h.size() : cgt + 1;
                continue;
            }
            if (kill) { i = gt + 1; continue; }               // fechamento órfão
            if (name == "br") { txt += '\n'; i = gt + 1; continue; }
            if (closing) {
                for (const char* k : NL)
                    if (name == k) { txt += '\n'; break; }
                i = gt + 1;
                continue;
            }
            i = gt + 1;                                       // abertura comum: descarta
        }
        txt = html_unescape(txt);
        std::string out;
        for (auto& ln0 : split(txt, '\n')) {
            std::string ln = trim(ln0);
            int letters = 0;
            for (unsigned char c : ln)
                if (std::isalpha(c) || c >= 0x80) letters++;
            if (letters < 25 || ln.size() < 40) continue;
            out += ln + "\n";
        }
        return utf8_sanitize(out);
    }

    static std::string wiki_summary(const std::string& host, const std::string& title) {
        std::string t = url_encode(replace_all(title, " ", "_"));
        std::string raw = WebClient::get(host, "/api/rest_v1/page/summary/" + t, 10);
        if (raw.empty()) return "";
        json j = json::parse(raw, nullptr, false);
        if (j.is_discarded() || !j.is_object()) return "";
        return json_str(j, "extract", "");
    }

    // melhores trechos de um texto, pelos termos da pergunta (em ordem de documento)
    static std::string pick_passages(const std::string& text, const std::vector<std::string>& terms, size_t budget) {
        auto sents = sentences(text);
        std::vector<std::pair<double, size_t>> sc;
        for (size_t i = 0; i < sents.size(); i++) {
            if (sents[i].size() < 45 || sents[i].size() > 500) continue;
            double s = term_hits(sents[i], terms);
            if (i < 2 && s > 0) s += 0.5;               // lead
            if (s > 0) sc.push_back({s, i});
        }
        std::stable_sort(sc.begin(), sc.end(),
                         [](const std::pair<double, size_t>& a, const std::pair<double, size_t>& b) { return a.first > b.first; });
        std::vector<size_t> pick;
        size_t used = 0;
        for (auto& kv : sc) {
            if (used + sents[kv.second].size() + 1 > budget) continue;
            pick.push_back(kv.second);
            used += sents[kv.second].size() + 1;
            if (pick.size() >= 8) break;
        }
        std::sort(pick.begin(), pick.end());
        std::string out;
        for (size_t i : pick) out += sents[i] + "\n";
        if (out.empty() && !sents.empty())
            out = sents[0].substr(0, std::min(budget, sents[0].size()));
        return trim(out);
    }

    // busca + leitura + ranking; devolve [{n,title,url,snippet,host,text}] e os termos
    static json gather(const std::string& q, int k_pages, int budget_total, std::vector<std::string>& terms) {
        terms = query_terms(q);
        json found = search(q, 8);
        struct Pg { json j; double score; std::string text; };
        std::vector<Pg> got;
        int reads = 0;
        for (auto& r : found) {
            if ((int)got.size() >= k_pages || reads >= 6) break;
            std::string url = r.value("url", "");
            std::string host = host_of(url);
            std::string text;
            bool is_wiki = host.find("wikipedia.org") != std::string::npos;
            if (is_wiki) {
                text = wiki_summary(host, r.value("title", ""));
                if (text.size() < 220) text = r.value("snippet", "");
            } else {
                reads++;
                std::string html = WebClient::get(host, path_of(url), 12);
                if (!html.empty()) text = extract_main_text(html);
            }
            if (trim(text).size() < 220) continue;
            double scv = 2.0 * term_hits(r.value("title", ""), terms) +
                         term_hits(text.substr(0, 2000), terms) +
                         (is_wiki ? 1.5 : 0.0) +
                         ((host.find(".gov") != std::string::npos || host.find(".edu") != std::string::npos) ? 1.0 : 0.0);
            got.push_back({r, scv, text.substr(0, 12000)});
        }
        std::stable_sort(got.begin(), got.end(),
                         [](const Pg& a, const Pg& b) { return a.score > b.score; });
        json pages = json::array();
        int budget = budget_total;
        int n = 0;
        for (auto& g : got) {
            if ((int)pages.size() >= k_pages || budget < 250) break;
            size_t per = std::min((size_t)budget, (size_t)(budget_total / k_pages + 200));
            std::string exc = pick_passages(g.text, terms, per);
            if (exc.size() < 80) continue;
            n++;
            json pg = g.j;
            pg["n"] = n;
            pg["host"] = host_of(g.j.value("url", ""));
            pg["text"] = exc;
            pages.push_back(pg);
            budget -= (int)exc.size();
        }
        return pages;
    }

    static std::string context_block(const json& pages) {
        std::string s = "[FONTES DA WEB — material pra responder. NÃO copie esta listagem, não mostre os links.]";
        for (auto& pg : pages)
            s += "\n[" + std::to_string(pg.value("n", 0)) + "] " + pg.value("title", "") +
                 " (" + pg.value("host", "") + ")\n" + pg.value("text", "") + "\n";
        return s;
    }

    static json sources_json(const json& pages) {
        json a = json::array();
        for (auto& pg : pages)
            a.push_back(json{{"title", pg.value("title", "")}, {"url", pg.value("url", "")},
                             {"snippet", pg.value("snippet", "")}});
        return a;
    }

    // resposta virou listagem de busca? (links, tags, bloco cru, trechos copiados)
    static bool looks_like_dump(const std::string& text, const json& pages) {
        std::string t = to_lower(text);
        size_t urls = 0;
        for (size_t p = t.find("http"); p != std::string::npos; p = t.find("http", p + 1)) urls++;
        if (urls >= 2) return true;
        if (t.find("<div") != std::string::npos || t.find("<p>") != std::string::npos ||
            t.find("<span") != std::string::npos) return true;
        if (t.find("[resultado da busca") != std::string::npos ||
            t.find("fontes da web") != std::string::npos) return true;
        // lista de títulos de sites ("… - Receitas.globo.com") — resposta de verdade
        // cita no máximo um domínio
        {
            static const std::regex dom(R"([a-z0-9-]+\.(com|br|org|net|gov|edu|io|pt)\b)",
                                        std::regex::icase);
            size_t domains = 0;
            for (std::sregex_iterator it(t.begin(), t.end(), dom), end; it != end; ++it) {
                domains++;
                if (domains >= 2) return true;
            }
        }
        std::string f = fold(text);
        int copies = 0;
        for (auto& pg : pages) {
            std::string src = fold(pg.value("text", ""));
            for (size_t off = 0; off + 90 <= f.size(); off += 45) {
                std::string chunk = f.substr(off, 90);
                if (src.find(chunk) != std::string::npos) { copies++; off += 300; }
            }
            if (copies >= 3) return true;
        }
        return copies >= 3;
    }

    // última linha de defesa: resposta extrativa montada SEM modelo
    static std::string extractive_fallback(const json& pages, const std::vector<std::string>& terms) {
        struct C { double s; size_t ord; std::string t; int n; };
        std::vector<C> cs;
        size_t ord = 0;
        for (auto& pg : pages) {
            int n = pg.value("n", 0);
            auto sents = sentences(pg.value("text", ""));
            int taken = 0;
            for (size_t i = 0; i < sents.size() && taken < 3; i++) {
                if (sents[i].size() < 50 || sents[i].size() > 400) continue;
                double s = term_hits(sents[i], terms);
                if (s <= 0) continue;
                cs.push_back({s + (i < 2 ? 0.5 : 0.0), ord++, sents[i], n});
                taken++;
            }
        }
        std::stable_sort(cs.begin(), cs.end(), [](const C& a, const C& b) { return a.s > b.s; });
        std::vector<C> top;
        for (size_t i = 0; i < cs.size() && i < 6; i++) top.push_back(cs[i]);
        std::stable_sort(top.begin(), top.end(), [](const C& a, const C& b) { return a.ord < b.ord; });
        // prosa curta com conectores — NÃO a listagem crua de fontes
        std::string out = "Resumindo o que encontrei: ";
        for (size_t i = 0; i < top.size(); i++) {
            out += top[i].t + " [" + std::to_string(top[i].n) + "]";
            if (i + 2 < top.size()) out += "; ";
            else if (i + 2 == top.size()) out += "; e ";
        }
        return out;
    }

    static std::string tidy(std::string text) {
        std::string out;
        static const std::regex url_line(R"(^(https?://|www\.))", std::regex::icase);
        for (auto& ln0 : split(text, '\n')) {
            std::string ln = trim(ln0);
            if (ln.empty()) continue;
            if (std::regex_search(ln, url_line)) continue;
            out += ln + "\n";
        }
        out = replace_all(out, "<think>", "");
        out = replace_all(out, "</think>", "");
        return trim(out);
    }
};

static const char* PROMPT_RESEARCH =
    "## Fontes da web (numeradas)\n"
    "No fim desta mensagem há FONTES DA WEB numeradas ([1], [2]...). Responda à pergunta do usuário EM PORTUGUÊS, com texto corrido, do jeito que uma pessoa explicaria a outra.\n"
    "- COMECE DIRETO COM A RESPOSTA: a primeira frase é a resposta à pergunta. NUNCA comece (nem preencha) com lista de fontes, títulos de sites, nomes de domínio ou URLs.\n"
    "- Frases curtas (máx. ~20 palavras), linguagem falada. Se a pergunta é 'como fazer' (receita, tutorial), dê os ingredientes/pontos e depois os passos em lista curta.\n"
    "- Ao afirmar um fato que veio de uma fonte, ponha o número dela no fim da frase: [1]. Mais de uma: [1][3].\n"
    "- PROIBIDO devolver lista de links, títulos de sites, trechos brutos, HTML, JSON ou log. Quem lê quer a resposta, não a busca.\n"
    "- Se as fontes não respondem, diga isso em uma frase e responda com o que você sabe, avisando que pode estar desatualizado.\n"
    "- Curto: ~150 palavras, salvo se a pergunta pedir passos detalhados.";


// ------------------------------------------------------------------ HTTP server
struct HttpReq {
    std::string method, path, query;
    std::map<std::string, std::string> headers;   // lowercase keys
    std::string body;
    int sock = -1;
    std::string key() const {
        auto it = headers.find("x-api-key");
        if (it != headers.end()) return it->second;
        it = headers.find("authorization");
        if (it != headers.end() && starts_with(it->second, "Bearer "))
            return it->second.substr(7);
        // ?key= (GET/SSE)
        if (!query.empty()) {
            for (auto& kv : split(query, '&')) {
                if (starts_with(kv, "key=")) return url_decode(kv.substr(4));
            }
        }
        // body json {"key": ...}
        if (!body.empty()) {
            try { json j = json::parse(body); if (j.contains("key")) return j.value("key",""); } catch (...) {}
        }
        return "";
    }
};

static bool recv_http(int sock, HttpReq& req, int timeout_s = 30) {
    std::string buf;
    char tmp[8192];
    auto deadline = Clock::now() + std::chrono::seconds(timeout_s);
    size_t hdr_end = std::string::npos;
    while (Clock::now() < deadline) {
        ax_pollfd pfd{sock, AX_POLLIN, 0};
        int pr = ax_poll(&pfd, 1, 500);
        if (pr <= 0) continue;
        int n = ax_recv(sock, tmp, (int)sizeof tmp, 0);
        if (n <= 0) return false;
        buf.append(tmp, n);
        hdr_end = buf.find("\r\n\r\n");
        if (hdr_end != std::string::npos) break;
        if (buf.size() > 65536) return false;
    }
    if (hdr_end == std::string::npos) return false;
    std::string head = buf.substr(0, hdr_end);
    req.body = buf.substr(hdr_end + 4);
    auto lines = split(head, '\n');
    if (lines.empty()) return false;
    auto first = split(trim(lines[0]), ' ');
    if (first.size() < 2) return false;
    req.method = first[0];
    auto pq = split(first[1], '?');
    req.path = pq[0];
    req.query = pq.size() > 1 ? pq[1] : "";
    for (size_t i = 1; i < lines.size(); i++) {
        auto kv = split(lines[i], ':');
        if (kv.size() < 2) continue;
        std::string k = to_lower(trim(kv[0]));
        std::string v = trim(kv[1]);
        for (size_t j = 2; j < kv.size(); j++) v += ":" + trim(kv[j]);
        req.headers[k] = v;
    }
    // body restante (Content-Length)
    auto it = req.headers.find("content-length");
    if (it != req.headers.end()) {
        size_t want = (size_t)atoi(it->second.c_str());
        while (req.body.size() < want && Clock::now() < deadline) {
            ax_pollfd pfd{sock, AX_POLLIN, 0};
            int pr = ax_poll(&pfd, 1, 500);
            if (pr <= 0) continue;
            int n = ax_recv(sock, tmp, (int)sizeof tmp, 0);
            if (n <= 0) break;
            req.body.append(tmp, n);
        }
    }
    return true;
}

struct HttpHelper {
    int sock;
    bool keep_alive;
    mutable bool sse_opened = false;    // v1.0.1: caminho de erro sabe se o stream abriu
    mutable std::mutex write_mu;        // v1.0.1: heartbeat × turno nunca intercalam writes
    bool send_raw(const std::string& data) const {
        std::lock_guard<std::mutex> lk(write_mu);
        size_t off = 0;
        while (off < data.size()) {
            int n = ax_send(sock, data.data() + off, (int)(data.size() - off), 0);
            if (n <= 0) return false;
            off += (size_t)n;
        }
        return true;
    }
    void header(int code, const std::string& ct, size_t len,
                const std::vector<std::pair<std::string,std::string>>& extra = {}) const {
        const char* why = code == 200 ? "OK" : code == 204 ? "No Content" :
                          code == 401 ? "Unauthorized" : code == 403 ? "Forbidden" :
                          code == 404 ? "Not Found" : code == 429 ? "Too Many Requests" :
                          code == 500 ? "Internal Server Error" : "OK";
        std::string h = "HTTP/1.1 " + std::to_string(code) + " " + why + "\r\n";
        h += "Server: axiond/" + std::string(VERSION) + "\r\n";
        h += "Content-Type: " + ct + "\r\n";
        if (len) h += "Content-Length: " + std::to_string(len) + "\r\n";
        h += "Access-Control-Allow-Origin: *\r\n";
        h += "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n";
        h += "Access-Control-Allow-Headers: Content-Type, X-API-Key, Authorization, X-Filename\r\n";
        for (auto& kv : extra) h += kv.first + ": " + kv.second + "\r\n";
        h += keep_alive ? "Connection: keep-alive\r\n" : "Connection: close\r\n";
        h += "\r\n";
        send_raw(h);
    }
    void json_out(const json& j, int code = 200,
                  const std::vector<std::pair<std::string,std::string>>& extra = {}) const {
        std::string b = j.dump(-1, ' ', false, json::error_handler_t::replace);
        header(code, "application/json; charset=utf-8", b.size(), extra);
        send_raw(b);
    }
    void sse_open() const {
        std::string h = "HTTP/1.1 200 OK\r\n";
        h += "Content-Type: text/event-stream; charset=utf-8\r\n";
        h += "Cache-Control: no-cache\r\n";
        h += "Access-Control-Allow-Origin: *\r\n";
        h += "X-Accel-Buffering: no\r\n";
        h += "Connection: close\r\n\r\n";
        send_raw(h);
        sse_opened = true;              // v1.0.1: agora o catch de erro manda error+done
    }
    bool sse(const json& j) const {
        return send_raw("data: " + j.dump(-1, ' ', false, json::error_handler_t::replace) + "\n\n");
    }
    // v1.0.1: comentário SSE de keep-alive — cliente ignora, a pilha TCP vê vida
    bool sse_ping() const { return send_raw(": hb\n\n"); }
};

// v1.0.1 — heartbeat do turno SSE: ping a cada ~10s enquanto a resposta corre.
// RAII: o destructor para a thread em TODOS os caminhos de saída de sse_turn.
struct SseHeartbeat {
    const HttpHelper* hp;
    std::atomic<bool> stop_{false};
    std::thread th;
    explicit SseHeartbeat(const HttpHelper* h) : hp(h) {
        if (!hp || !hp->sse_opened) return;
        th = std::thread([this] {
            while (!stop_.load()) {
                for (int i = 0; i < 20 && !stop_.load(); i++)
                    std::this_thread::sleep_for(std::chrono::milliseconds(500));
                if (stop_.load()) break;
                if (!hp->sse_ping()) break;   // cliente caiu: para de pingar
            }
        });
    }
    ~SseHeartbeat() {
        stop_ = true;
        if (th.joinable()) th.join();
    }
};

// ------------------------------------------------------------------ estáticos (site Next export)
struct MimeMap { const char* ext, *mime; };
static const MimeMap MIMES[] = {
    {"html","text/html; charset=utf-8"}, {"js","text/javascript; charset=utf-8"},
    {"css","text/css; charset=utf-8"},   {"json","application/json; charset=utf-8"},
    {"svg","image/svg+xml"},             {"png","image/png"}, {"jpg","image/jpeg"},
    {"jpeg","image/jpeg"},               {"gif","image/gif"}, {"ico","image/x-icon"},
    {"woff","font/woff"},                {"woff2","font/woff2"}, {"ttf","font/ttf"},
    {"map","application/json"},          {"txt","text/plain; charset=utf-8"},
    {"webmanifest","application/manifest+json"}, {"wasm","application/wasm"},
    {"webp","image/webp"},               {"avif","image/avif"},
};

static bool serve_static(const HttpHelper& hp, const HttpReq& req) {
    if (CFG.site_dir.empty() || !file_exists(CFG.site_dir)) return false;
    std::string rel = req.path == "/" ? "/index.html" : req.path;
    // blindagem contra path traversal
    std::string full = CFG.site_dir + rel;
    if (full.find("..") != std::string::npos) return false;
    std::string data = file_slurp(full);
    bool is_file = !data.empty();
    if (!is_file && rel.rfind("/fonts/", 0) == 0) return false;   // fonte ausente → 404, não index.html
    if (!is_file) {
        // Next: rota sem arquivo → index.html (client-side routing /term, /outra)
        data = file_slurp(CFG.site_dir + "/index.html");
        if (data.empty()) return false;
        // no-cache no html: sem isso o navegador mostra o site VELHO depois de
        // atualizar o ~/Axion/site (o index é a porta de entrada, revalida sempre)
        std::vector<std::pair<std::string, std::string>> nh{{"Cache-Control", "no-cache"}};
        hp.header(200, "text/html; charset=utf-8", data.size(), nh);
        hp.send_raw(data);
        return true;
    }
    std::string ext = rel.substr(rel.rfind('.') + 1);
    const char* mime = "application/octet-stream";
    for (auto& m : MIMES)
        if (ext == m.ext) { mime = m.mime; break; }
    bool immutable = rel.find("/_next/static/") == 0 || rel.rfind("/fonts/", 0) == 0;
    std::vector<std::pair<std::string,std::string>> cache_hdr;
    if (immutable) {
        cache_hdr.push_back({"Cache-Control","public, max-age=31536000, immutable"});
    } else if (ext == "html" || ext == "json" || ext == "svg" || ext == "webmanifest" ||
               ext == "txt" || ext == "ico") {
        // entrada/marca do site: revalida sempre (os chunks do _next têm hash no nome)
        cache_hdr.push_back({"Cache-Control","no-cache"});
    }
    hp.header(200, mime, data.size(), cache_hdr);
    hp.send_raw(data);
    return true;
}

// ------------------------------------------------------------------ rotas /api/providers (gateway)
// Mesma API key do resto do servidor; cliques de configuração não consomem a janela.
// ------------------------------------------------------------------ base64 (encode p/ vision)
static const char B64T[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
static std::string base64_encode(const std::string& in) {
    std::string out;
    out.reserve(((in.size() + 2) / 3) * 4);
    int val = 0, valb = -6;
    for (unsigned char c : in) {
        val = (val << 8) + c;
        valb += 8;
        while (valb >= 0) {
            out.push_back(B64T[(val >> valb) & 0x3F]);
            valb -= 6;
        }
    }
    if (valb > -6) out.push_back(B64T[((val << 8) >> (valb + 8)) & 0x3F]);
    while (out.size() % 4) out.push_back('=');
    return out;
}

// ------------------------------------------------------------------ wallpapers (v0.15)
// PNG/JPEG/WEBP do celular → ~/Axion/wallpapers (index em wallpapers.json). O site
// lista, escolhe e apaga; o arquivo serve em /wallpapers/<arquivo> com ?key= (o <img>
// e o background-image não mandam header — a chave vai na query, como no resto da API).
struct WallItem { std::string id, file, name, mime; size_t bytes = 0; double ts = 0; };
class WallpaperStore {
public:
    void init(const std::string& dir) {
        dir_ = dir;
        ax_mkdir(dir.c_str(), 0770);
        json j = json::parse(file_slurp(dir + "/index.json"), nullptr, false);
        if (!j.is_discarded() && j.is_object())
            for (auto& w : j.value("items", json::array())) {
                WallItem it;
                it.id = json_str(w, "id", "");
                it.file = json_str(w, "file", "");
                it.name = json_str(w, "name", "");
                it.mime = json_str(w, "mime", "image/png");
                it.bytes = (size_t)json_int(w, "bytes", 0);
                it.ts = w.value("ts", 0.0);
                if (!it.id.empty() && !it.file.empty()) items_.push_back(it);
            }
    }
    json list() {
        std::lock_guard<std::mutex> lk(m_);
        json a = json::array();
        for (auto& w : items_)
            a.push_back(json{{"id", w.id}, {"name", w.name}, {"mime", w.mime},
                             {"bytes", w.bytes}, {"ts", w.ts}, {"url", "/wallpapers/" + w.file}});
        return json{{"items", a}};
    }
    // magic bytes: só PNG/JPEG/WEBP passam (não confio no Content-Type do cliente)
    static const char* sniff(const std::string& d) {
        if (d.size() > 8 && (unsigned char)d[0] == 0x89 && d.compare(1, 3, "PNG") == 0) return "image/png";
        if (d.size() > 3 && (unsigned char)d[0] == 0xFF && (unsigned char)d[1] == 0xD8 && (unsigned char)d[2] == 0xFF) return "image/jpeg";
        if (d.size() > 12 && d.compare(0, 4, "RIFF") == 0 && d.compare(8, 4, "WEBP") == 0) return "image/webp";
        return nullptr;
    }
    bool add(const std::string& name, const std::string& data, WallItem* out, std::string* err) {
        const char* mime = sniff(data);
        if (!mime) { if (err) *err = "formato não suportado — manda PNG, JPEG ou WEBP"; return false; }
        if (data.size() > 12 * 1024 * 1024) { if (err) *err = "imagem grande demais (limite: 12MB)"; return false; }
        WallItem it;
        it.id = "wp" + gen_id(8);
        it.mime = mime;
        it.name = trim(name).substr(0, 80);
        if (it.name.empty()) it.name = "wallpaper";
        it.bytes = data.size();
        it.ts = now_ts();
        it.file = it.id + (mime == std::string("image/png") ? ".png" : mime == std::string("image/jpeg") ? ".jpg" : ".webp");
        std::lock_guard<std::mutex> lk(m_);
        // teto de 24 wallpapers: entrou o 25º, sai o mais velho (nunca passa de ~288MB)
        while (items_.size() >= 24) {
            auto oldest = std::min_element(items_.begin(), items_.end(),
                                           [](const WallItem& a, const WallItem& b) { return a.ts < b.ts; });
            std::string of = oldest->file;
            items_.erase(oldest);
            ax_unlink((dir_ + "/" + of).c_str());
        }
        std::ofstream f(dir_ + "/" + it.file, std::ios::binary | std::ios::trunc);
        if (!f) { if (err) *err = "não consegui gravar em " + dir_; return false; }
        f.write(data.data(), (std::streamsize)data.size());
        f.close();
        items_.push_back(it);
        save_locked();
        if (out) *out = it;
        return true;
    }
    bool del(const std::string& id) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto it2 = items_.begin(); it2 != items_.end(); ++it2)
            if (it2->id == id) {
                std::string f = it2->file;
                items_.erase(it2);
                save_locked();
                ax_unlink((dir_ + "/" + f).c_str());
                return true;
            }
        return false;
    }
    // só devolve caminho de arquivo QUE ESTÁ NO INDEX (nada de traversal)
    std::string path_of_file(const std::string& file) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& w : items_)
            if (w.file == file) return dir_ + "/" + w.file;
        return "";
    }
    bool item_by_id(const std::string& id, WallItem* out) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& w : items_)
            if (w.id == id) { if (out) *out = w; return true; }
        return false;
    }

private:
    void save_locked() {
        json a = json::array();
        for (auto& w : items_)
            a.push_back(json{{"id", w.id}, {"file", w.file}, {"name", w.name},
                             {"mime", w.mime}, {"bytes", w.bytes}, {"ts", w.ts}});
        file_spit(dir_ + "/index.json", json{{"items", a}}.dump(1));
    }
    std::string dir_;
    std::vector<WallItem> items_;
    std::mutex m_;
};
static WallpaperStore* WALLS = nullptr;

// ------------------------------------------------------------------ prefs sincronizadas (v1.0)
// Um JSON por usuário em ~/Axion/prefs.json: tema, wallpaper escolhido, cursor,
// persona, NoThinking… o MESMO estado em todo device que logar (task "sincroniza
// coisas do usuário por dispositivos").
class PrefsStore {
public:
    void init(const std::string& file) {
        file_ = file;
        json j = json::parse(file_slurp(file), nullptr, false);
        if (!j.is_discarded() && j.is_object()) store_ = j;
    }
    json get(const std::string& user) {
        std::lock_guard<std::mutex> lk(m_);
        auto it = store_.find(user);
        if (it != store_.end() && it->is_object()) return *it;
        return json::object();
    }
    bool put(const std::string& user, const json& prefs, std::string* err) {
        if (!prefs.is_object()) { if (err) *err = "prefs precisa ser um objeto JSON"; return false; }
        if (prefs.dump().size() > 512 * 1024) { if (err) *err = "prefs grande demais (limite: 512KB)"; return false; }
        std::lock_guard<std::mutex> lk(m_);
        store_[user] = prefs;
        json out = store_;
        file_spit(file_, out.dump(1));
        return true;
    }
private:
    std::string file_;
    json store_ = json::object();
    std::mutex m_;
};
static PrefsStore* PREFS = nullptr;

// ------------------------------------------------------------------ cursores custom (v1.0)
// PNG/JPEG/WEBP/SVG/.ico/.cur/.ani do celular → ~/Axion/cursors. O site aplica via
// CSS cursor:url(); a rota serve com ?key= pois cursor em CSS não manda header.
struct CursorItem { std::string id, file, name, mime; size_t bytes = 0; double ts = 0; };
class CursorStore {
public:
    void init(const std::string& dir) {
        dir_ = dir;
        ax_mkdir(dir.c_str(), 0770);
        json j = json::parse(file_slurp(dir + "/index.json"), nullptr, false);
        if (!j.is_discarded() && j.is_object())
            for (auto& w : j.value("items", json::array())) {
                CursorItem it;
                it.id = json_str(w, "id", "");
                it.file = json_str(w, "file", "");
                it.name = json_str(w, "name", "");
                it.mime = json_str(w, "mime", "image/png");
                it.bytes = (size_t)json_int(w, "bytes", 0);
                it.ts = w.value("ts", 0.0);
                if (!it.id.empty() && !it.file.empty()) items_.push_back(it);
            }
    }
    json list() {
        std::lock_guard<std::mutex> lk(m_);
        json a = json::array();
        for (auto& c : items_)
            a.push_back(json{{"id", c.id}, {"name", c.name}, {"mime", c.mime},
                             {"bytes", c.bytes}, {"ts", c.ts}, {"url", "/cursors/" + c.file}});
        return json{{"items", a}};
    }
    // magic bytes: PNG/JPEG/WEBP/.ico/.cur (00 00 01|02 00)/.ani (RIFF…ACON) + SVG textual
    static const char* sniff(const std::string& d) {
        if (d.size() > 8 && (unsigned char)d[0] == 0x89 && d.compare(1, 3, "PNG") == 0) return "image/png";
        if (d.size() > 3 && (unsigned char)d[0] == 0xFF && (unsigned char)d[1] == 0xD8 && (unsigned char)d[2] == 0xFF) return "image/jpeg";
        if (d.size() > 12 && d.compare(0, 4, "RIFF") == 0 && d.compare(8, 4, "WEBP") == 0) return "image/webp";
        if (d.size() > 12 && d.compare(0, 4, "RIFF") == 0 && d.compare(8, 4, "ACON") == 0) return "image/x-ani";
        if (d.size() > 4 && (unsigned char)d[0] == 0x00 && (unsigned char)d[1] == 0x00 &&
            ((unsigned char)d[2] == 0x01 || (unsigned char)d[2] == 0x02) && (unsigned char)d[3] == 0x00) return "image/x-icon";
        if (starts_with(trim(d), "<")) return "image/svg+xml";
        return nullptr;
    }
    bool add(const std::string& name, const std::string& data, CursorItem* out, std::string* err) {
        const char* mime = sniff(data);
        if (!mime) { if (err) *err = "formato não suportado — manda PNG, JPEG, WEBP, SVG, .ico, .cur ou .ani"; return false; }
        if (data.size() > 2 * 1024 * 1024) { if (err) *err = "cursor grande demais (limite: 2MB)"; return false; }
        CursorItem it;
        it.id = "cur" + gen_id(8);
        it.mime = mime;
        it.name = trim(name).substr(0, 80);
        if (it.name.empty()) it.name = "cursor";
        it.bytes = data.size();
        it.ts = now_ts();
        it.file = it.id + (mime == std::string("image/png") ? ".png"
                 : mime == std::string("image/jpeg") ? ".jpg"
                 : mime == std::string("image/webp") ? ".webp"
                 : mime == std::string("image/svg+xml") ? ".svg"
                 : mime == std::string("image/x-ani") ? ".ani" : ".cur");
        std::lock_guard<std::mutex> lk(m_);
        // teto de 24 cursores: entrou o 25º, sai o mais velho
        while (items_.size() >= 24) {
            auto oldest = std::min_element(items_.begin(), items_.end(),
                                           [](const CursorItem& a, const CursorItem& b) { return a.ts < b.ts; });
            std::string of = oldest->file;
            items_.erase(oldest);
            ax_unlink((dir_ + "/" + of).c_str());
        }
        std::ofstream f(dir_ + "/" + it.file, std::ios::binary | std::ios::trunc);
        if (!f) { if (err) *err = "não consegui gravar em " + dir_; return false; }
        f.write(data.data(), (std::streamsize)data.size());
        f.close();
        items_.push_back(it);
        save_locked();
        if (out) *out = it;
        return true;
    }
    bool del(const std::string& id) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto it2 = items_.begin(); it2 != items_.end(); ++it2)
            if (it2->id == id) {
                std::string f = it2->file;
                items_.erase(it2);
                save_locked();
                ax_unlink((dir_ + "/" + f).c_str());
                return true;
            }
        return false;
    }
    std::string path_of_file(const std::string& file) {
        std::lock_guard<std::mutex> lk(m_);
        for (auto& c : items_)
            if (c.file == file) return dir_ + "/" + c.file;
        return "";
    }
private:
    void save_locked() {
        json a = json::array();
        for (auto& c : items_)
            a.push_back(json{{"id", c.id}, {"file", c.file}, {"name", c.name},
                             {"mime", c.mime}, {"bytes", c.bytes}, {"ts", c.ts}});
        file_spit(dir_ + "/index.json", json{{"items", a}}.dump(1));
    }
    std::string dir_;
    std::vector<CursorItem> items_;
    std::mutex m_;
};
static CursorStore* CURS = nullptr;

// ------------------------------------------------------------------ paleta por visão (v0.15)
// Manda a imagem pro modelo de vision (roteamento "vision"; em auto, escolhe o primeiro
// modelo com visão — Gemini na frente) e pede 6 cores dominantes em JSON.
static std::vector<int> ver_nums(const std::string& s) {
    std::vector<int> v;
    bool any = false;
    for (char ch : s) {
        if (std::isdigit((unsigned char)ch)) {
            if (!any) { v.push_back(0); any = true; }
            v.back() = v.back() * 10 + (ch - '0');
        } else
            any = false;
    }
    return v;
}
static bool ver_newer(const std::string& a, const std::string& b) { return ver_nums(a) > ver_nums(b); }

// roteamento "vision" (ref explícito) ou auto: com chave → Gemini primeiro → qualquer
// provedor; dentro do provedor, modelo favorito com visão → o primeiro com visão
static bool pick_vision_model(Provider* pv, ProvModel* pm, std::string* err) {
    Routing rt = PROVS->routing_copy();
    if (!rt.vision.empty() && rt.vision != "auto" && rt.vision != "local") {
        if (PROVS->find(rt.vision, *pv, *pm)) return true;
        if (err) *err = "modelo de visão '" + rt.vision + "' não está cadastrado";
        return false;
    }
    json m = PROVS->masked();
    std::vector<std::string> order;
    for (auto& p : m["providers"])
        if (p.value("enabled", false) && p.value("hasKey", false)) {
            std::string pid = json_str(p, "id", "");
            if (json_str(p, "preset", "") == "gemini") order.insert(order.begin(), pid);
            else order.push_back(pid);
        }
    for (auto& pid : order) {
        Provider pvx;
        if (!PROVS->get(pid, pvx)) continue;
        const ProvModel* best = nullptr;
        for (auto& mm : pvx.models) {
            if (!mm.caps.vision) continue;
            if (!best || (mm.fav && !best->fav)) best = &mm;
        }
        if (best) { *pv = pvx; *pm = *best; return true; }
    }
    if (err) *err = "nenhum modelo de visão — cadastre o Google Gemini (chave grátis no AI Studio) no painel de Provedores";
    return false;
}

// o pedido em si (não-streaming: a resposta é um JSON pequeno)
static json vision_palette(const std::string& mime, const std::string& b64, std::string* err, std::string* who) {
    Provider pv;
    ProvModel pm;
    if (!pick_vision_model(&pv, &pm, err)) return json();
    std::string prompt =
        "Você é um extrator de paleta de cores. Analise a imagem e responda SOMENTE com um JSON compacto "
        "(sem markdown, sem texto fora dele), neste formato exato: "
        "{\"nome\":\"nome curto da vibe em português\",\"cores\":[\"#rrggbb\",\"#rrggbb\",\"#rrggbb\",\"#rrggbb\",\"#rrggbb\",\"#rrggbb\"]} "
        "— 6 cores dominantes nesta ordem: fundo escuro, fundo secundário, destaque principal, destaque "
        "secundário, texto claro, texto suave. Hex sem alpha.";
    json msgs = json::array({json{{"role", "user"}, {"content", prompt}}});
    GenParams p;
    p.temp = 0.2f;
    p.max_tokens = 300;
    p.imgs.push_back({mime, b64});
    StreamCtx c;
    c.think = false;
    c.alive = []() { return true; };
    if (!gw_chat(pv, pm, "", msgs, p, c)) {
        if (err) *err = c.err.empty() ? "o modelo de visão não respondeu" : c.err;
        return json();
    }
    if (who) *who = c.model_name;
    std::string t = trim(c.text);
    size_t a = t.find('{'), b2 = t.rfind('}');
    if (a == std::string::npos || b2 == std::string::npos || b2 <= a) {
        if (err) *err = "o modelo não devolveu JSON: " + t.substr(0, 140);
        return json();
    }
    json j = json::parse(t.substr(a, b2 - a + 1), nullptr, false);
    if (j.is_discarded() || !j.is_object() || !j.contains("cores") || !j["cores"].is_array()) {
        if (err) *err = "JSON da paleta veio estranho: " + t.substr(0, 140);
        return json();
    }
    return j;
}

// ------------------------------------------------------------------ preset LOL-Mode (v0.15)
// Base = melhor Flash do Gemini · Coding = modelo favorito do NIM (o que o usuário
// escolheu com a estrela) · Search = Hydrogen com reserva no Flash · visão = Gemini.
static bool provider_pick(const std::string& preset, Provider* pv) {
    json m = PROVS->masked();
    for (auto& p : m["providers"])
        if (json_str(p, "preset", "") == preset && p.value("enabled", false) && p.value("hasKey", false)) {
            return PROVS->get(json_str(p, "id", ""), *pv);
        }
    return false;
}
static const ProvModel* model_like(const Provider& pv, const char* needle) {
    const ProvModel* best = nullptr;
    std::string n = to_lower(needle);
    for (auto& m : pv.models) {
        std::string l = to_lower(m.id);
        if (l.find(n) == std::string::npos) continue;
        if (!best || ver_newer(m.id, best->id) || (m.fav && !best->fav)) best = &m;
    }
    return best;
}

static void handle_providers(HttpHelper& hp, HttpReq& req) {
    if (AUTH->enabled_) {
        std::string who;
        int retry;
        std::string st = AUTH->check(req.key(), false, &who, &retry);
        if (st != "ok") {
            if (st == "limited") hp.json_out({{"error", "rate limit — aguarde " + std::to_string(retry) + "s"}}, 429);
            else hp.json_out({{"error", "faça login com usuário e senha"}, {"auth_required", true}}, 401);
            return;
        }
    }
    std::string path = req.path;
    json b = json::object();
    if (!req.body.empty()) {
        b = json::parse(req.body, nullptr, false);
        if (!b.is_object()) b = json::object();
    }

    if (req.method == "GET" && path == "/api/providers") {
        hp.json_out(PROVS->masked());
        return;
    }
    if (req.method == "PUT" && path == "/api/providers") {
        json out;
        std::string err;
        if (!PROVS->upsert(b, &out, &err)) { hp.json_out({{"error", err}}, 400); return; }
        hp.json_out(out);                       // Provider mascarado (sem a chave)
        return;
    }
    if (req.method == "DELETE" && path == "/api/providers") {
        std::string id;
        for (auto& kv : split(req.query, '&'))
            if (starts_with(kv, "id=")) id = url_decode(kv.substr(3));
        if (!PROVS->remove(id)) { hp.json_out({{"error", "provedor não encontrado"}}, 404); return; }
        hp.json_out({{"ok", true}});
        return;
    }
    if (req.method == "POST" && path == "/api/providers/discover") {
        Provider pv;
        if (!PROVS->get(json_str(b, "providerId", ""), pv)) { hp.json_out({{"error", "provedor não encontrado"}}, 404); return; }
        if (pv.api_key.empty()) { hp.json_out({{"error", "cadastre a chave antes de descobrir modelos"}}, 400); return; }
        std::vector<ProvModel> found;
        std::string err;
        int ms = 0;
        if (!gw_discover(pv, found, &err, &ms)) {
            hp.json_out({{"error", err.empty() ? "descoberta falhou" : scrub_key(err, pv.api_key)}, {"ms", ms}}, 502);
            return;
        }
        PROVS->merge_models(pv.id, found);
        json ms_j = json::array();
        for (auto& m : found) ms_j.push_back(model_json(m));
        hp.json_out({{"models", ms_j}, {"ms", ms}});
        return;
    }
    if (req.method == "POST" && path == "/api/providers/test") {
        Provider pv;
        if (!PROVS->get(json_str(b, "providerId", ""), pv)) { hp.json_out({{"error", "provedor não encontrado"}}, 404); return; }
        std::string mid = json_str(b, "modelId", "");
        if (mid.empty()) {
            // teste só de conexão: lista os modelos
            std::vector<ProvModel> found;
            std::string err;
            int ms = 0;
            bool ok = gw_discover(pv, found, &err, &ms);
            json out{{"ok", ok}, {"ms", ms}};
            if (ok) out["count"] = found.size();
            else out["error"] = scrub_key(err, pv.api_key);
            hp.json_out(out);
            return;
        }
        ProvModel pm;
        Provider ptmp;
        if (!PROVS->find(pv.id + "/" + mid, ptmp, pm)) {
            hp.json_out({{"error", "modelo não está na lista — descubra ou adicione antes"}}, 404);
            return;
        }
        StreamCtx c;
        c.alive = []() { return true; };
        int ms = 0;
        bool ok = gw_ping(pv, pm, c, &ms);
        bool reasoned = ok && !trim(c.reason).empty();
        json out{{"ok", ok}, {"ms", ms}};
        if (ok) {
            out["reply"] = trim(c.text).substr(0, 80);
            out["reasoning"] = reasoned;
        } else {
            out["error"] = scrub_key(c.err.empty() ? "sem resposta" : c.err, pv.api_key);
        }
        PROVS->set_tested(pv.id, mid, ok, reasoned);
        hp.json_out(out);
        return;
    }
    if (req.method == "POST" && path == "/api/providers/fav") {
        PROVS->set_fav(json_str(b, "providerId", ""), json_str(b, "modelId", ""), json_bool(b, "fav", false));
        hp.json_out({{"ok", true}});
        return;
    }
    if (req.method == "POST" && path == "/api/providers/models") {
        std::string pid = json_str(b, "providerId", ""), mid = json_str(b, "modelId", "");
        if (pid.empty() || mid.empty()) { hp.json_out({{"error", "providerId e modelId obrigatórios"}}, 400); return; }
        if (!PROVS->patch_model(pid, mid, b)) { hp.json_out({{"error", "provedor ou modelo não encontrado"}}, 404); return; }
        json out = PROVS->provider_out(pid);
        if (out.is_null()) { hp.json_out({{"error", "provedor não encontrado"}}, 404); return; }
        hp.json_out(out);
        return;
    }
    if (req.method == "POST" && path == "/api/providers/routing") {
        hp.json_out(PROVS->set_routing(b));
        return;
    }
    if (req.method == "POST" && path == "/api/providers/lol-preset") {
        json log = json::array();
        Provider gem, nim;
        bool has_gem = provider_pick("gemini", &gem);
        bool has_nim = provider_pick("nim", &nim);
        if (!has_gem && !has_nim) {
            hp.json_out({{"ok", false},
                         {"error", "preset LOL precisa do Google Gemini (chave grátis no AI Studio) e/ou NVIDIA NIM "
                                   "(grátis com conta NVIDIA) cadastrados com chave no painel acima"}});
            return;
        }
        json r;
        // Base (PartialThinking e Partial-EntireMessage do LOL): o melhor Flash do Gemini
        if (has_gem) {
            const ProvModel* flash = model_like(gem, "flash");
            if (flash) {
                r["chat"] = gem.id + "/" + flash->id;
                log.push_back("Base → " + gem.name + " · " + flash->id);
            }
            const ProvModel* hydro = model_like(gem, "hydrogen");
            if (hydro) {
                r["research"] = gem.id + "/" + hydro->id;
                log.push_back("Search (SearchMessage) → " + gem.name + " · " + hydro->id);
            }
            if (flash) {
                r["fallback"] = gem.id + "/" + flash->id;   // Hydrogen deu erro → Flash assume
                log.push_back(std::string("Fallback de busca → ") + (hydro ? "Flash" : "Flash (idem Base)"));
            }
            const ProvModel* vis = nullptr;
            for (auto& m : gem.models) {
                if (!m.caps.vision) continue;
                if (!vis || (m.fav && !vis->fav) || (!vis->fav && ver_newer(m.id, vis->id))) vis = &m;
            }
            if (vis) {
                r["vision"] = gem.id + "/" + vis->id;
                log.push_back("Visão (paleta) → " + gem.name + " · " + vis->id);
            }
        } else {
            log.push_back("Gemini não cadastrado — Base/Search seguem no que já estava");
        }
        // Coding (Coding e CodeThinking do LOL): o modelo que o usuário estrelou no NIM
        if (has_nim) {
            const ProvModel* pick = nullptr;
            for (auto& m : nim.models) {
                if (!m.fav) continue;
                if (!pick || (m.caps.reasoning && !pick->caps.reasoning)) pick = &m;
            }
            if (!pick)
                for (auto& m : nim.models)
                    if (m.caps.reasoning) { pick = &m; break; }
            if (!pick && !nim.models.empty()) pick = &nim.models[0];
            if (pick) {
                r["code"] = nim.id + "/" + pick->id;
                log.push_back("Coding → " + nim.name + " · " + pick->id);
            }
        } else {
            log.push_back("NIM não cadastrado — Coding segue no que já estava");
        }
        json out = PROVS->set_routing(r);
        hp.json_out(json{{"ok", true}, {"routing", out}, {"log", log}});
        return;
    }
    hp.json_out({{"error", "rota de provedores desconhecida"}}, 404);
}

// ------------------------------------------------------------------ uma rodada de geração (local × provedor)
// Rodada no modelo local. Devolve false se o cliente caiu (ou /api/stop).
static bool local_turn(const HttpHelper& hp, const std::string& sys, const json& msgs,
                       const GenParams& p, std::string& text, std::string& reason) {
    if (CFG.model_path.empty()) {   // modo gateway: não há motor local
        hp.sse({{"type", "error"},
                {"message", "sem modelo local nesta instalação (modo gateway) — escolha um provedor em Provedores, ou instale um modelo em Modelos"}});
        hp.sse({{"type", "done"}});
        return true;
    }
    std::string prompt = AX_ENGINE.apply_chat_template(msgs, true);
    ThinkTag ts;
    AxDelFilter axdel;          // AxionAI v1.0: <axdel:N> apaga na bolha (o motor local também)
    bool alive = true;
    std::string raw_text;       // texto cru SEM raciocínio (com marcadores) — p/ casar a cauda
    auto emit_text = [&](const std::string& piece) {
        raw_text += piece;
        for (auto& ax : axdel.feed(piece, false)) {
            if (ax.erase_n >= 0) {
                long n = std::min<long>(ax.erase_n, (long)text.size());
                if (n > 0) {
                    text.erase(text.size() - (size_t)n);
                    alive = hp.sse({{"type", "erase"}, {"n", n}});
                }
                continue;
            }
            if (ax.text.empty()) continue;
            text += ax.text;
            alive = hp.sse({{"type", "delta"}, {"text", ax.text}});
        }
    };
    auto cb = [&](const std::string& piece) {
        for (auto& pr : ts.feed(piece)) {
            if (pr.second) {
                reason += pr.first;
                alive = hp.sse({{"type", "reasoning"}, {"text", pr.first}});
            } else {
                emit_text(pr.first);
            }
        }
        return alive && !g_turn_stop.load();
    };
    // keep_prefix = o system prompt: se a janela estourar, o corte preserva a
    // identidade (o modelo nunca "vira o usuário" por perder o começo do prompt)
    std::string full = AX_ENGINE.generate(prompt, p, cb, nullptr, sys);
    for (auto& pr : ts.flush()) {
        if (pr.second) { reason += pr.first; alive = hp.sse({{"type", "reasoning"}, {"text", pr.first}}); }
        else emit_text(pr.first);
    }
    for (auto& ax : axdel.flush())
        if (!ax.text.empty()) emit_text(ax.text);
    // o motor segura pedaços no fim (marker) e não passa pro callback — completa o texto
    if (full.size() > raw_text.size() && full.compare(0, raw_text.size(), raw_text) == 0) {
        std::string tail = full.substr(raw_text.size());
        emit_text(tail);
    }
    json st = AX_ENGINE.stats();
    hp.sse({{"type", "usage"},
            {"prompt", st.value("in", 0)}, {"generated", st.value("out", 0)},
            {"ms", (int)(st.value("s", 0.0) * 1000)}});
    hp.sse({{"type", "model"}, {"model", "Axion local"}});
    hp.sse({{"type", "stats"}, {"stats", st}});
    return alive;
}

// Rodada num modelo de provedor (gateway). Devolve false se o cliente caiu.
static bool gateway_turn(HttpHelper& hp, const Provider& pv, const ProvModel& pm,
                         const std::string& sys, const json& msgs, const GenParams& p,
                         bool think, std::string& text, std::string& reason) {
    StreamCtx c;
    c.think = think;
    bool ok = true;
    c.alive = [&]() { return ok && !g_turn_stop.load(); };
    c.on_text = [&](const std::string& piece, bool is_reason) {
        if (is_reason) reason += piece; else text += piece;
        ok = hp.sse({{"type", is_reason ? "reasoning" : "delta"}, {"text", piece}});
    };
    // AxionAI v1.0: o gateway já filtrou o marcador e apagou do c.text dele — aqui
    // apaga da cópia do turno e avisa o cliente (a bolha apaga na hora)
    c.on_erase = [&](long n) {
        if ((long)text.size() >= n) text.erase(text.size() - (size_t)n);
        hp.sse({{"type", "erase"}, {"n", n}});
    };
    double t0 = now_ts();
    bool sent = gw_chat(pv, pm, sys, msgs, p, c);
    double ms = (now_ts() - t0) * 1000;
    if (!sent && text.empty())
        hp.sse({{"type", "error"}, {"message", c.err.empty() ? pv.name + ": sem resposta" : c.err}});
    else if (!sent)
        hp.sse({{"type", "error"}, {"message", "resposta interrompida — " + (c.err.empty() ? "conexão caiu" : c.err)}});
    hp.sse({{"type", "usage"},
            {"prompt", c.usage.value("prompt", 0)}, {"generated", c.usage.value("generated", 0)},
            {"ms", (int)ms}});
    hp.sse({{"type", "model"}, {"model", c.model_name.empty() ? (pv.name + " · " + pm.id) : c.model_name}});
    return ok;
}

// ------------------------------------------------------------------ orçamento de contexto + compactação (estilo OpenCode)
// História que não cabe é cortada por FRONTEIRA DE MENSAGEM do lado mais velho,
// com o system prompt intacto (o corte antigo no generate() picava o prompt no
// meio do token — o modelo perdia a identidade inteira e "virava o usuário").
// Antes de cortar, tenta compactar: resumo estruturado das mensagens velhas +
// tail recente verbatim — o mesmo contrato do auto-compact do OpenCode.

static void fit_history(json& msgs, size_t budget_chars) {
    if (msgs.size() <= 2) return;                 // system + 1: nada a cortar
    size_t used = 0, first = msgs.size();
    for (size_t i = msgs.size(); i-- > 1;) {
        size_t sz = msgs[i].value("content", "").size() + 16;
        if (used + sz > budget_chars) break;      // cabe só de i+1 em diante
        used += sz;
        first = i;
    }
    if (first >= msgs.size()) first = msgs.size() - 1;   // a ÚLTIMA mensagem fica sempre
    if (first > 1) msgs.erase(msgs.begin() + 1, msgs.begin() + (long)first);
}

static const char* COMPACT_FMT =
    "Use ESTE formato (omita seções não aplicáveis; bullets curtos de uma linha):\n"
    "## Objetivo\n- [uma ou duas frases sobre o que o usuário quer]\n"
    "## Requisitos\n- [restrições e preferências ditas pelo usuário, ou (nenhum)]\n"
    "## Decisões\n- [decisões tomadas e por quê, ou (nenhum)]\n"
    "## Estado do trabalho\n### Concluído\n- [metas prontas, ou (nenhum)]\n"
    "### Em andamento\n- [o que está sendo feito agora, ou (nenhum)]\n"
    "### Bloqueado\n- [o que trava e por quê, ou (nenhum)]\n"
    "## Próximos passos\n1. [lista ordenada das próximas ações, ou (nenhum)]\n"
    "## Arquivos relevantes\n- `caminho`: [por que importa] (máx. 15)\n"
    "## Contexto importante\n- [fatos que outro agente precisa e não descobre sozinho]\n\n"
    "Regras: preserve caminhos, comandos, erros e URLs EXATOS; não inclua preâmbulo "
    "nem explicação; não continue a tarefa; devolva SOMENTE o resumo.";

/** Uma tentativa de compactar s->messages: resumo estruturado das velhas + tail verbatim.
 *  Retorna true se compactou (história já substituída). Falhou → false (o fit_history corta depois). */
static bool maybe_compact(HttpHelper* hp, Session* s, bool use_provider,
                         const Provider& pv, const ProvModel& pm, size_t budget_chars) {
    size_t hist_chars = 0;
    for (auto& m : s->messages) hist_chars += m.value("content", "").size() + 16;
    if (hist_chars <= budget_chars) return false;
    int n = (int)s->messages.size();
    if (n < 12 || n - s->compact_at < 8) return false;   // pouca coisa nova desde a última
    const size_t keep = 6;                                // tail verbatim (OpenCode: "keep")
    if ((size_t)n <= keep + 2) return false;

    std::string transcript;
    for (int i = 0; i + (int)keep < n; i++) {
        auto& m = s->messages[i];
        if (!m.is_object()) continue;
        std::string role = m.value("role", "user") == "assistant" ? "ASSISTENTE" : "USUÁRIO";
        std::string c = m.value("content", "");
        size_t lim = is_harness_msg(c) ? 600 : 2200;       // saída de terminal: só o essencial
        if (c.size() > lim) c = c.substr(0, lim) + " [...cortado]";
        transcript += role + ": " + c + "\n\n";
    }

    std::string sys = "Você resume conversas entre um usuário e o assistente dele (o Axion) "
                      "para que outro agente continue o trabalho depois da compactação de contexto. "
                      "Resuma só o que o usuário e o assistente disseram e fizeram.";
    json req = json::array({json{{"role", "system"}, {"content", sys}},
                             json{{"role", "user"},
                                  {"content", "CONVERSA (mais antiga primeiro):\n\n" + transcript +
                                   "\n\n" + COMPACT_FMT}}});
    GenParams cp;
    cp.temp = 0.2f;
    cp.max_tokens = 800;
    std::string out;
    if (use_provider) {
        StreamCtx c2;
        c2.think = false;
        c2.alive = [] { return true; };
        gw_chat(pv, pm, sys, req, cp, c2);        // silencioso: sem SSE, só juntar texto
        out = trim(c2.text);
    } else {
        std::string prompt = AX_ENGINE.apply_chat_template(req, true);
        // 5 args: (prompt, params, on_delta, err, keep_prefix) — o sys é o keep_prefix
        out = trim(AX_ENGINE.generate(prompt, cp, nullptr, nullptr, sys));
    }
    if (out.size() < 40 || out.size() > 8000 || out.find("## Objetivo") == std::string::npos)
        return false;

    json kept = json::array();
    for (int i = n - (int)keep; i < n; i++) kept.push_back(s->messages[i]);
    json sum_msg{{"role", "user"},
                 {"harness", true},
                 {"content", std::string("[RESUMO DA CONVERSA — contexto compactado automaticamente; "
                                          "bloco do HARNESS, não fala do usuário]\n<summary>\n") +
                              out + "\n</summary>"}};
    json new_msgs = json::array();
    new_msgs.push_back(sum_msg);
    for (auto& k : kept) new_msgs.push_back(k);
    s->messages = new_msgs;
    s->compact_at = (int)s->messages.size();
    SESS->save(*s);
    if (hp) hp->sse({{"type", "compact"}, {"state", "contexto compactado"}});
    return true;
}

static const char* PROMPT_LOL =
    "## MODO LOL\n"
    "Está ligado o modo LOL do Axion. Responda com humor leve e energia de risada — pode usar emojis 😂🤣 — "
    "mas SEM perder a utilidade: a resposta tem que estar correta e resolver o que foi pedido. "
    "Regra de ouro: primeiro resolve, depois dá a risada. Nunca transforme erro em piada: se não souber, diga.\n";

// AxionAI v1.0 — o "NoThinking" virou pensamento avançado: sem bloco de raciocínio
// separado, a IA pensa ESCREVENDO e se corrime apagando (marcador <axdel:N> — o
// servidor traduz pro evento "erase", a bolha apaga de verdade no site e no CLI)
static const char* PROMPT_AXIONAI =
    "## AXION AI v1.0 — PENSAMENTO AVANÇADO (NoThinking)\n"
    "Você não tem bloco de raciocínio separado nesta conversa: você PENSA ESCREVENDO, como uma pessoa de verdade.\n"
    "· Pense enquanto escreve: pode raciocinar em voz alta no meio da resposta, em frases curtas e naturais.\n"
    "· Pense ANTES de executar: no modo Work, diga em 1 linha o que o comando vai fazer antes de mandar.\n"
    "· Errou, digitou errado ou mudou de ideia enquanto escrevia? APAGUE e reescreva: emita <axdel:N> — "
    "N é o número de CARACTERES que você quer apagar DO FIM da sua própria mensagem. Depois continue na versão "
    "certa. Pode usar quantas vezes quiser — é assim que você 'rabisca' antes de entregar.\n"
    "· O marcador <axdel:N> nunca aparece para o usuário (ele só apaga). Não o mencione nem o explique.\n";

// ------------------------------------------------------------------ SSE do turno de chat
static void sse_turn(HttpHelper& hp, HttpReq& req, const json& b, bool is_step) {
    std::string sid = b.value("session_id", "");
    // quem está falando (do token) — vai pro system prompt chamar pelo nome
    std::string who;
    {
        int ra = 0;
        if (AUTH) AUTH->check(req.key(), false, &who, &ra);
    }
    Session* s = SESS->get(sid);
    if (!s) { hp.json_out({{"error", "sessão inválida"}}, 404); return; }
    std::string mode = b.value("mode", "") == "code" ? "code" :
                       b.value("mode", "") == "lol" ? "lol" :
                       b.value("mode", "") == "chat" ? "chat" : s->mode;
    if (mode != "code" && mode != "lol" && mode != "chat") mode = "chat";
    s->mode = mode;
    GenParams p;
    p.temp = std::max(0.f, std::min((float)b.value("temp", 0.7), 1.5f));
    p.max_tokens = std::max(64, std::min((int)b.value("max_tokens", 1024), 2048));
    bool auto_approve = b.value("auto", false);
    std::string effort = b.value("effort", "");
    if (effort != "low" && effort != "medium" && effort != "high") effort.clear();
    p.effort = effort;
    g_turn_stop = false;                       // /api/stop é POR TURNO agora
    hp.sse_open();
    // v1.0.1 — o stream nunca fica mudo por cima de 10s (busca web, provedor lento,
    // modelo grande carregando): heartbeat em comentário SSE. RAII para sozinho
    // em TODOS os returns daqui pra baixo.
    SseHeartbeat hb_(&hp);

    if (!is_step) {
        bool regen = b.value("regenerate", false);
        std::string content = trim(b.value("content", ""));
        if (!regen && content.empty()) {
            hp.sse({{"type", "error"}, {"message", "mensagem vazia"}});
            hp.sse({{"type", "done"}});
            return;
        }
        if (regen) {
            while (!s->messages.empty() && s->messages.back().value("role", "") == "assistant")
                s->messages.erase(s->messages.end() - 1);
        } else {
            s->messages.push_back(json{{"role", "user"}, {"content", content}});
            if (s->title == "Nova conversa" && !content.empty())
                s->title = content.substr(0, 60);
        }
    }

    // ---- memórias relevantes entram no system ----
    std::string mem_block;
    if (MEM && MEM->ok() && !s->messages.empty()) {
        std::string last_user;
        for (auto it = s->messages.rbegin(); it != s->messages.rend(); ++it)
            if (it->value("role", "") == "user") { last_user = it->value("content", ""); break; }
        auto hits = MEM->search(last_user, 4);
        static const std::regex personal(R"((meu|minha|meus|minhas|eu\s|quem\s+eu|quantos\s+anos))", std::regex::icase);
        if (hits.empty() && std::regex_search(last_user, personal)) {
            json recent = MEM->all(3);
            for (auto& r : recent) hits.push_back({r.value("text", ""), r.value("ts", 0.0)});
        }
        if (!hits.empty()) {
            mem_block = "\n\n[SUAS MEMÓRIAS DE CONVERSAS ANTERIORES — fatos guardados sobre o usuário; use se relevante:]";
            for (auto& h : hits) mem_block += "\n· " + h.first;
            mem_block += "\n[FIM DAS MEMÓRIAS]";
            json hh = json::array();
            for (auto& h : hits) hh.push_back(h.first.substr(0, 90));
            hp.sse({{"type", "memory"}, {"hits", hh}});
        }
    }

    // ---- quem responde ----------------------------------------------------
    std::string model_ref = json_str(b, "model", "local");
    if (model_ref == "auto") {
        Routing rt = PROVS->routing_copy();
        // LOL usa o MESMO Base do chat (no preset LOL: Gemini Flash) · Code usa o roteamento de código
        model_ref = mode == "code" ? rt.code : rt.chat;
    }
    Provider PV;
    ProvModel PM;
    bool use_provider = false;
    if (!model_ref.empty() && model_ref != "local") {
        if (PROVS->find(model_ref, PV, PM)) {
            if (PV.enabled && !PV.api_key.empty()) use_provider = true;
            else hp.sse({{"type", "error"}, {"message", "provedor '" + PV.name + "' está desativado ou sem chave — uso o Axion local"}});
        } else {
            hp.sse({{"type", "error"}, {"message", "modelo '" + model_ref + "' não está cadastrado — uso o Axion local"}});
        }
    }
    bool think = json_bool(b, "think", false) && (!use_provider || PM.caps.reasoning);

    // ---- decide a busca (2.0) ---------------------------------------------
    std::string last_user_now;
    for (auto it = s->messages.rbegin(); it != s->messages.rend(); ++it)
        if (it->value("role", "") == "user" && it->value("content", "").find("[RESULTADO DA BUSCA WEB") == std::string::npos) {
            last_user_now = it->value("content", "");
            break;
        }
    int web_mode = 2;                          // cliente antigo: só com pedido explícito
    if (b.contains("web") && b["web"].is_boolean()) web_mode = b["web"].get<bool>() ? 1 : 0;
    bool searched = false;
    json pages = json::array();
    std::vector<std::string> rterms;
    if (!last_user_now.empty() && Research::should_search(last_user_now, web_mode != 0 && mode != "code" && mode != "lol")) {
        searched = true;
        std::string q = Research::clean_query(last_user_now);
        hp.sse({{"type", "search"}, {"q", q}, {"state", "buscando"}});
        // pipeline visível: SearchThinking = consulta do Axion LOCAL (regex/limpeza, 0 tokens),
        // SearchMessage = o modelo de pesquisa resume (no preset LOL: Gemini Hydrogen)
        hp.sse({{"type", "pipeline"}, {"stage", "search-thinking"}, {"model", "Axion local · consulta"}});
        // a tarefa "pesquisa" pode ter modelo próprio
        std::string rref = PROVS->routing_copy().research;
        if (!rref.empty() && rref != "local") {
            Provider RP;
            ProvModel RM;
            if (PROVS->find(rref, RP, RM) && RP.enabled && !RP.api_key.empty()) {
                PV = RP;
                PM = RM;
                use_provider = true;
                hp.sse({{"type", "pipeline"}, {"stage", "search-message"},
                        {"model", PV.name + " · " + PM.id}});
            }
        }
        pages = Research::gather(q, use_provider ? 5 : 4, use_provider ? 6500 : 2800, rterms);
        json srcs = Research::sources_json(pages);
        hp.sse({{"type", "search"},
                {"state", pages.empty() ? "vazio (sem internet?)" : "ok"}, {"results", srcs}});
        if (!pages.empty()) hp.sse({{"type", "sources"}, {"results", srcs}});
    }

    std::string sys_prompt = (mode == "code" ? PROMPT_CODE : PROMPT_CHAT);
    if (mode == "code") sys_prompt += "\n\nDiretório de trabalho atual: " + s->cwd;
    if (mode == "lol") sys_prompt += "\n\n" + std::string(PROMPT_LOL);
    if (!think) sys_prompt += "\n\n" + std::string(PROMPT_AXIONAI);
    if (!who.empty())
        sys_prompt += "\n\n[QUEM ESTÁ FALANDO COM VOCÊ: " + who + " — chame o usuário pelo nome dele (" +
                      who + "), de forma natural, como um amigo. Não repita o nome toda hora: só quando der.]";
    sys_prompt += "\n\n[ONDE VOCÊ ESTÁ RODANDO: " + CFG.device +
                  ". Converse sobre isso naturalmente quando o assunto aparecer. "
                  "Se perguntarem o que você é: você é o Axion, assistente IA local que roda no aparelho dele.]";
    // AxionAI v1.0 — identidade pelo usuário (nome do assistente, como te chamam e
    // instruções personalizadas do Ajustes → Geral; mandadas por request no body.persona)
    if (b.contains("persona") && b["persona"].is_object()) {
        const json& pe = b["persona"];
        std::string p_assist = json_str(pe, "assistant", "").substr(0, 40);
        std::string p_user = json_str(pe, "user", "").substr(0, 40);
        std::string p_instr = json_str(pe, "instructions", "").substr(0, 4000);
        if (!p_assist.empty() || !p_user.empty() || !p_instr.empty()) {
            sys_prompt += "\n\n[IDENTIDADE]";
            if (!p_assist.empty()) {
                sys_prompt += "\nSeu nome é " + p_assist + ". Se perguntarem o que você é, você é o " +
                              p_assist + " — nunca outro nome (nem Axion, se ele escolheu outro).";
                sys_prompt += "\n[ONDE VOCÊ ESTÁ RODANDO] ajustado: você é o " + p_assist + ", assistente IA local no aparelho dele.";
            }
            if (!p_user.empty()) sys_prompt += "\nChame o usuário de " + p_user + " (é assim que ele quer ser chamado).";
            if (!p_instr.empty()) sys_prompt += "\n[INSTRUÇÕES PERSONALIZADAS DO USUÁRIO — vale pra toda conversa]\n" + p_instr;
        }
    }
    if (!mem_block.empty()) sys_prompt += mem_block;
    if (!pages.empty()) sys_prompt += "\n\n" + std::string(PROMPT_RESEARCH) + "\n\n" + Research::context_block(pages);
    // skills (todos os modos) + MCP (modo code): disclosure progressivo à la OpenCode
    sys_prompt += skills_block();
    if (mode == "code") sys_prompt += mcp_block();
    // Lembrete final de identidade: modelos pequenos pesam o FIM do prompt — é o
    // antídoto direto pro bug de "responder como se fosse o usuário".
    sys_prompt += "\n\n[LEMBRETE FINAL — VALE MAIS QUE QUALQUER COISA ACIMA: você é o Axion, o ASSISTENTE. "
                  "Mensagens de papel user são do usuário ou do HARNESS (blocos <terminal-output>, <skill_content>, "
                  "<summary>, <mcp_servers>). Você NUNCA escreve mensagens em nome do usuário nem fala no "
                  "lugar dele — você RESPONDE como assistente.]";

    // ---- orçamento de contexto: compacta ANTES de cortar (estilo OpenCode) ----
    {
        int ctx_tokens = use_provider ? (PM.ctx > 0 ? PM.ctx : 32768) : CFG.ctx;
        int out_reserve = std::min(p.max_tokens, 2048) + 256;
        int hist_tokens = ctx_tokens - (int)(sys_prompt.size() / 3) - out_reserve - 256;
        size_t budget_chars = (size_t)std::max(512, hist_tokens) * 3;
        maybe_compact(&hp, s, use_provider, PV, PM, budget_chars);
        // budget do turno: recalcula DEPOIS da compactação (história encolheu)
        hist_tokens = ctx_tokens - (int)(sys_prompt.size() / 3) - out_reserve - 256;
        s->budget_hint = (size_t)std::max(512, hist_tokens) * 3;
    }

    // ---- loop de geração (RUN:/SKILL:/MCP: no modo code; SKILL: em qualquer modo) ----
    int iters = 0;
    while (true) {
        iters++;
        json msgs = json::array();
        msgs.push_back(json{{"role", "system"}, {"content", sys_prompt}});
        for (auto& m : s->messages)
            if (m.value("role", "") == "user" || m.value("role", "") == "assistant")
                msgs.push_back(m);
        if (msgs.size() > (size_t)(CFG.max_hist + 1))
            msgs.erase(msgs.begin() + 1, msgs.end() - CFG.max_hist);
        fit_history(msgs, s->budget_hint);   // corte por fronteira de mensagem — system intacto

        std::string text, reason;
        bool alive;
        if (use_provider)
            alive = gateway_turn(hp, PV, PM, sys_prompt, msgs, p, think, text, reason);
        else
            alive = local_turn(hp, sys_prompt, msgs, p, text, reason);
        // ---- fallback (v0.15): o modelo da tarefa falhou SEM texto → UMA tentativa no
        //      reserva (preset LOL: Hydrogen deu erro → Gemini Flash assume) ----
        if (alive && use_provider && text.empty() && iters == 1 && !g_turn_stop.load()) {
            Routing rt = PROVS->routing_copy();
            std::string cur = PV.id + "/" + PM.id;
            if (!rt.fallback.empty() && rt.fallback != cur) {
                Provider FP;
                ProvModel FM;
                if (PROVS->find(rt.fallback, FP, FM) && FP.enabled && !FP.api_key.empty()) {
                    hp.sse({{"type", "pipeline"}, {"stage", "fallback"},
                            {"model", FP.name + " · " + FM.id}});
                    PV = FP;
                    PM = FM;
                    alive = gateway_turn(hp, PV, PM, sys_prompt, msgs, p, think, text, reason);
                }
            }
        }
        if (!alive) { SESS->save(*s); hp.sse({{"type", "done"}}); return; }

        // ---- guarda anti-dump: resposta virou listagem da busca? refaz uma vez ----
        if (searched && !pages.empty() && !text.empty() && Research::looks_like_dump(text, pages)) {
            hp.sse({{"type", "reset"}});
            text.clear();
            reason.clear();
            std::string fix = sys_prompt +
                "\n\n[ATENÇÃO: a tentativa anterior devolveu a listagem de fontes/trechos brutos em vez de responder. Escreva AGORA só a resposta: prosa em português, direta, sem links, sem títulos de sites, sem copiar a listagem.]";
            if (use_provider)
                gateway_turn(hp, PV, PM, fix, msgs, p, false, text, reason);
            else
                local_turn(hp, fix, msgs, p, text, reason);
            if (!text.empty() && Research::looks_like_dump(text, pages)) {
                std::string fb = Research::extractive_fallback(pages, rterms);
                if (!fb.empty()) {
                    text = fb;
                    hp.sse({{"type", "delta"}, {"text", fb}});
                }
            }
        }

        // guarda de papel: nada que pareça fala do usuário entra no histórico
        text = sanitize_assistant(text);
        json am = json{{"role", "assistant"}, {"content", text}};
        if (use_provider) am["model"] = PV.name + " · " + PM.id;
        s->messages.push_back(am);

        if (iters >= 6) break;
        // ---- SKILL: disclosure progressivo (qualquer modo — carrega a skill e replaneja) ----
        bool loaded_any = false;
        for (auto& id : parse_skill_ids(text)) {
            if (skill_loaded(s->messages, id)) continue;
            const SkillInfo* found = nullptr;
            {
                std::lock_guard<std::mutex> lk(SKILLS_M);
                for (auto& sk : SKILLS) if (sk.id == id) found = &sk;
            }
            if (!found) continue;
            s->messages.push_back(json{{"role", "user"}, {"harness", true}, {"content", skill_message(*found)}});
            loaded_any = true;
        }
        if (loaded_any) { SESS->save(*s); continue; }
        if (mode != "code") break;
        // ---- RUN: + MCP: (modo code; mesmo fluxo de aprovação) ----
        auto cmds = parse_run_cmds(text);
        auto mcalls = parse_mcp_calls(text);
        std::vector<std::string> fresh;
        for (auto& c : cmds)
            if (std::find(s->last_cmds.begin(), s->last_cmds.end(), c) == s->last_cmds.end())
                fresh.push_back(c);
        for (auto& mc : mcalls) {
            std::string disp = "MCP: " + json_str(mc, "server", "") + " " + json_str(mc, "tool", "");
            std::string a = trim(json_str(mc, "args", ""));
            if (!a.empty()) disp += " " + a;
            if (std::find(s->last_cmds.begin(), s->last_cmds.end(), disp) == s->last_cmds.end())
                fresh.push_back(disp);
        }
        if (fresh.empty()) break;
        s->last_cmds = fresh;
        if (auto_approve) {
            std::vector<json> results;
            for (auto& c : fresh) {
                if (starts_with(c, "MCP: ")) continue;    // MCP roda pelo array mcalls abaixo
                json r = run_command(c, s->cwd, &s->cwd);
                r["type"] = "cmd";                          // evento tipado: UI mostra o bloco de comando
                results.push_back(r);
                hp.sse(r);
            }
            for (auto& mc : mcalls) {
                std::string disp = "MCP: " + json_str(mc, "server", "") + " " + json_str(mc, "tool", "");
                std::string a = trim(json_str(mc, "args", ""));
                if (!a.empty()) disp += " " + a;
                if (std::find(fresh.begin(), fresh.end(), disp) == fresh.end()) continue;
                json args = json::parse(json_str(mc, "args", ""), nullptr, false);
                if (args.is_discarded()) args = json::object();
                json r = mcp_call(json_str(mc, "server", ""), json_str(mc, "tool", ""), args);
                r["type"] = "cmd";
                results.push_back(r);
                hp.sse(r);
            }
            s->messages.push_back(json{{"role", "user"}, {"harness", true}, {"content", tool_message(results, s->cwd)}});
            SESS->save(*s);
            continue;
        }
        // aprovação: commands = strings legíveis; mcp = detalhes das chamadas
        json pend{{"id", gen_id(10)}, {"commands", fresh}};
        if (!mcalls.empty()) pend["mcp"] = mcalls;
        s->pending = pend;
        SESS->save(*s);
        hp.sse({{"type", "approval"}, {"id", s->pending.value("id", "")}, {"commands", fresh}});
        break;
    }
    // memória de longo prazo (assíncrona, não bloqueia a resposta)
    if (!is_step && !s->messages.empty()) {
        std::string last_user;
        for (auto it = s->messages.rbegin(); it != s->messages.rend(); ++it)
            if (it->value("role", "") == "user" && !is_harness_msg(it->value("content", ""))) {
                last_user = it->value("content", "");
                break;
            }
        std::string last_ass;
        for (auto it = s->messages.rbegin(); it != s->messages.rend(); ++it)
            if (it->value("role", "") == "assistant") { last_ass = it->value("content", ""); break; }
        if (!last_user.empty()) {
            memory_extract(last_user, last_ass);
        }
    }
    SESS->save(*s);
    hp.sse({{"type", "done"}});
}


// ------------------------------------------------------------------ higiene de fim de vida (v1.0.1)

// Loga o que antes era std::terminate (thread sem catch = daemon INTEIRO morto).
// Nem que seja pra gente VER o motivo depois — ~/Axion/axiond_errors.log.
static void log_crash(const char* onde, const char* oque) {
    std::string path = CFG.axion_dir + "/axiond_errors.log";
    std::ofstream f(path, std::ios::app);
    char tbuf[64] = {0};
    time_t t = ::time(nullptr);
    struct tm tmv{};
#ifdef _WIN32
    localtime_s(&tmv, &t);
#else
    localtime_r(&t, &tmv);
#endif
    ::strftime(tbuf, sizeof tbuf, "%F %T", &tmv);
    std::cerr << "AXION ERRO INTERNO (" << onde << "): " << (oque ? oque : "?") << "\n";
    if (!f) return;
    f << "[" << tbuf << "] " << onde << ": " << (oque ? oque : "?") << "\n";
}

// FIN antes do close: fechar socket com bytes não lidos no receive buffer manda
// RST em vez de FIN — o cliente via isso como "unexpected end of stream". Drenamos
// até 240ms e fechamos limpo.
static void close_grace(int sock) {
    if (sock < 0) return;
    ax_shutdown_wr(sock);
    ax_pollfd pfd{sock, AX_POLLIN, 0};
    char sink[2048];
    int waited = 0;
    while (waited < 240) {
        int pr = ax_poll(&pfd, 1, 60);
        if (pr < 0) break;
        if (pr == 0) { waited += 60; continue; }
        int n = ax_recv(sock, sink, (int)sizeof sink, 0);
        if (n <= 0) break;
    }
    ax_close(sock);
}

// ------------------------------------------------------------------ roteador
static void handle_conn(int sock) {
    HttpReq req;
    req.sock = sock;
    if (!recv_http(sock, req)) { close_grace(sock); return; }
    // v1.0.1 — Connection: close HONESTO: este roteador atende UM request e fecha.
    // Dizer keep-alive e fechar era a promessa falsa que envenenava o pool do
    // cliente (okhttp reaproveitava socket morto → "unexpected end of stream").
    HttpHelper hp{sock, false};

    // OPTIONS → CORS preflight
    if (req.method == "OPTIONS") {
        hp.header(204, "text/plain", 0);
        close_grace(sock);
        return;
    }

    // ---- /term: página standalone do terminal (sem depender do React) ----
    if (req.path == "/term" || starts_with(req.path, "/term/")) {
        if (req.path != "/term/") {
            std::string f = CFG.site_dir.empty() ? "" : CFG.site_dir + "/term" + req.path.substr(5);
            if (!f.empty() && f.find("..") == std::string::npos) {
                std::string data = file_slurp(f);
                if (!data.empty()) {
                    std::string ext = f.substr(f.rfind('.') + 1);
                    const char* mime = "application/javascript; charset=utf-8";
                    if (ext == "css") mime = "text/css; charset=utf-8";
                    hp.header(200, mime, data.size());
                    hp.send_raw(data);
                    close_grace(sock);
                    return;
                }
            }
        }
        std::string page = file_slurp(CFG.axion_dir + "/web/term.html");
        if (page.empty()) page = "<h1>Axion /term</h1><p>term.html ausente</p>";
        hp.header(200, "text/html; charset=utf-8", page.size());
        hp.send_raw(page);
        close_grace(sock);
        return;
    }

    // ---- health (sem auth) ----
    if (req.path == "/api/health") {
        hp.json_out({{"ok", true},
                     {"version", VERSION},
                     {"model", file_exists(CFG.model_path) ? CFG.model_path.substr(CFG.model_path.rfind('/')+1) : "?"},
                     {"engine", CFG.model_path.empty() ? "gateway (sem modelo local)"
                                                       : "llama.cpp (C++)"},
                     {"threads", CFG.threads},
                     {"ctx", CFG.ctx},
                     {"busy", false},
                     {"memories", MEM && MEM->ok()},
                     {"skills", (int)[]{ std::lock_guard<std::mutex> lk(SKILLS_M); return (int)SKILLS.size(); }()},
                     {"auth", AUTH->active()},
                     {"providers", PROVS ? (long)PROVS->count() : 0L},
                     {"ports", CFG.ports},
                     {"os", ax_platform()}});
        close_grace(sock);
        return;
    }

    // ---- /api/term/stream (SSE do PTY) e /api/term/input ----
    if (starts_with(req.path, "/api/term/")) {
        // terminal = shell NA MÁQUINA: exige sessão válida igual ao chat
        if (AUTH->active()) {
            std::string who; int retry;
            std::string st = AUTH->check(req.key(), false, &who, &retry);
            if (st != "ok") {
                hp.json_out({{"error","faça login pra usar o terminal"}, {"auth_required", true}}, 401);
                close_grace(sock);
                return;
            }
        }
        if (req.method == "POST" && req.path == "/api/term/new") {
            json b; try { b = json::parse(req.body); } catch (...) {}
            Pty p = TERM.spawn(b.value("cwd", ""));
            std::thread(&TermHub::reader_loop, &TERM, p.id).detach();
            hp.json_out({{"id", p.id}});
            close_grace(sock);
            return;
        }
        if (req.method == "POST" && req.path == "/api/term/input") {
            json b; try { b = json::parse(req.body); } catch (...) {}
            TERM.write(b.value("id",""), b.value("data",""));
            hp.json_out({{"ok", true}});
            close_grace(sock);
            return;
        }
        if (req.method == "POST" && req.path == "/api/term/resize") {
            json b; try { b = json::parse(req.body); } catch (...) {}
            TERM.resize(b.value("id",""), b.value("cols",110), b.value("rows",32));
            hp.json_out({{"ok", true}});
            close_grace(sock);
            return;
        }
        if (req.method == "GET" && req.path == "/api/term/stream") {
            std::string id;
            for (auto& kv : split(req.query, '&'))
                if (starts_with(kv, "id=")) id = url_decode(kv.substr(3));
            if (!TERM.alive(id)) { hp.json_out({{"error","pty morto"}}, 404); close_grace(sock); return; }
            hp.sse_open();
            TERM.attach(id, sock);
            hp.sse({{"type","hello"},{"id", id}});
            return;   // socket fica vivo: reader_loop escreve nele
        }
        hp.json_out({{"error","rota de terminal desconhecida"}}, 404);
        close_grace(sock);
        return;
    }

    // ---- auth para o resto da API (token de sessão emitido no /api/login) ----
    auto auth_ok = [&](bool consume) -> bool {
        if (!AUTH->active()) return true;
        std::string who; int retry = 0;
        std::string st = AUTH->check(req.key(), consume, &who, &retry);
        if (st == "ok") return true;
        if (st == "unknown")
            hp.json_out({{"error","faça login com usuário e senha (crie um acesso no Termux: axiond --add-user NOME)"},
                         {"auth_required", true}}, 401);
        else
            hp.json_out({{"error","muitas requisições (" + who + ") — aguarde " + std::to_string(retry) + "s"},
                          {"retry_after", retry}}, 429, {{"Retry-After", std::to_string(retry)}});
        return false;
    };

    // ---- API JSON ----
    if (starts_with(req.path, "/api/")) {
        // ---- acesso: login/logout são públicas; /api/me exige token ----
        if (req.method == "POST" && req.path == "/api/login") {
            json b = json::parse(req.body, nullptr, false);
            if (!b.is_object()) b = json::object();
            std::string name = json_str(b, "user", ""), pass = json_str(b, "pass", "");
            if (name.empty() || pass.empty()) {
                hp.json_out({{"error","manda user e pass"}}, 400);
                close_grace(sock); return;
            }
            UserEntry u;
            if (USERS->verify(name, pass, &u)) {
                hp.json_out({{"token", AUTH->issue(u)}, {"user", u.name}, {"limit_s", u.limit_s}});
            } else {
                ax_sleep_ms(400);   // freio pra força bruta
                hp.json_out({{"error","usuário ou senha errados"},
                             {"auth_required", AUTH->active()}}, AUTH->active() ? 401 : 400);
            }
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/logout") {
            AUTH->revoke(req.key());
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        if (req.method == "GET" && req.path == "/api/me") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            hp.json_out({{"me", AUTH->me(req.key())}, {"enabled", AUTH->active()}});
            close_grace(sock); return;
        }
        if (req.method == "GET" && req.path == "/api/sessions") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            hp.json_out(SESS->list());
            close_grace(sock); return;
        }
        if (req.method == "GET" && starts_with(req.path, "/api/session")) {
            std::string sid;
            for (auto& kv : split(req.query, '&')) if (starts_with(kv, "id=")) sid = url_decode(kv.substr(3));
            Session* s = SESS->get(sid);
            if (!s) { hp.json_out({{"error","sessão não encontrada"}}, 404); close_grace(sock); return; }
            json j = {{"id", s->id}, {"title", s->title}, {"cwd", s->cwd}, {"mode", s->mode},
                      {"messages", s->messages}, {"pending", s->pending}};
            hp.json_out(j);
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/session") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            json b; try { b = json::parse(req.body); } catch (...) {}
            Session* s = SESS->create(b.value("cwd", getenv("HOME")));
            hp.json_out({{"id", s->id}, {"title", s->title}, {"cwd", s->cwd},
                         {"mode", s->mode}, {"messages", json::array()}, {"pending", nullptr}});
            close_grace(sock); return;
        }
        if (req.method == "DELETE" && starts_with(req.path, "/api/session")) {
            if (!auth_ok(false)) { close_grace(sock); return; }
            std::string sid;
            for (auto& kv : split(req.query, '&')) if (starts_with(kv, "id=")) sid = url_decode(kv.substr(3));
            SESS->del(sid);
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        if (req.method == "GET" && (req.path == "/api/memories" || req.path == "/api/memories/search")) {
            if (!auth_ok(false)) { close_grace(sock); return; }
            if (req.path == "/api/memories/search") {
                std::string q;
                for (auto& kv : split(req.query, '&')) if (starts_with(kv, "q=")) q = url_decode(kv.substr(2));
                json out = json::array();
                for (auto& h : MEM->search(q, 8)) out.push_back(json{{"text", h.first}, {"ts", h.second}});
                hp.json_out(out);
            } else {
                hp.json_out(MEM->all());
            }
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/memories") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            json b; try { b = json::parse(req.body); } catch (...) {}
            MEM->add(b.value("text",""));
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        if (req.method == "DELETE" && req.path == "/api/memories") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            json b; try { b = json::parse(req.body); } catch (...) {}
            hp.json_out({{"ok", MEM->del(b.value("id", 0))}});
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/search") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            json b; try { b = json::parse(req.body); } catch (...) {}
            hp.json_out(WebClient::search(b.value("q",""), b.value("k", 4)));
            close_grace(sock); return;
        }
        if (req.method == "POST" && (req.path == "/api/chat" || req.path == "/api/step")) {
            if (!auth_ok(req.path == "/api/chat")) { close_grace(sock); return; }
            json b; try { b = json::parse(req.body); } catch (...) {
                hp.json_out({{"error","json inválido"}}, 400); close_grace(sock); return;
            }
            if (req.path == "/api/chat") {
                // v1.0.1 — exceção aqui era std::terminate: o DAEMON INTEIRO morria e
                // TODAS as conexões caiam juntas (era a raiz invisível do erro).
                try {
                    sse_turn(hp, req, b, false);
                } catch (const std::exception& e) {
                    log_crash("chat", e.what());
                    try {
                        if (hp.sse_opened) {
                            hp.sse({{"type","error"},{"message","erro interno no axiond — a resposta foi interrompida, mas o daemon segue vivo; dá pra continuar"}});
                            hp.sse({{"type","done"}});
                        } else {
                            hp.json_out({{"error","erro interno no axiond"}}, 500);
                        }
                    } catch (...) {}
                } catch (...) {
                    log_crash("chat", "exceção desconhecida");
                    try { if (hp.sse_opened) hp.sse({{"type","done"}}); } catch (...) {}
                }
            } else {
                // aprovação de comando
                Session* s = SESS->get(b.value("session_id",""));
                if (!s) { hp.json_out({{"error","sessão inválida"}}, 404); close_grace(sock); return; }
                json p = s->pending;
                if (p.is_null() || p.value("id","") != b.value("cmd_id","")) {
                    hp.sse_open();
                    hp.sse({{"type","error"},{"message","não há comando pendente nessa sessão"}});
                    hp.sse({{"type","done"}});
                    close_grace(sock); return;
                }
                hp.sse_open();
                bool approved = b.value("approved", false);
                std::vector<json> results;
                if (approved) {
                    for (auto& c : p["commands"]) {
                        std::string cmd = c.get<std::string>();
                        if (starts_with(cmd, "MCP: ")) continue;   // MCP executa pelo array "mcp"
                        json r = run_command(cmd, s->cwd, &s->cwd);
                        r["type"] = "cmd";
                        results.push_back(r);
                        hp.sse(r);
                    }
                    if (p.contains("mcp") && p["mcp"].is_array())
                        for (auto& mc : p["mcp"]) {
                            json args = json::parse(json_str(mc, "args", ""), nullptr, false);
                            if (args.is_discarded()) args = json::object();
                            json r = mcp_call(json_str(mc, "server", ""), json_str(mc, "tool", ""), args);
                            r["type"] = "cmd";
                            results.push_back(r);
                            hp.sse(r);
                        }
                } else {
                    for (auto& c : p["commands"])
                        results.push_back(json{{"cmd", c}, {"blocked", true},
                                               {"why","negado pelo usuário"}, {"code", nullptr},
                                               {"out",""}, {"err",""}});
                    hp.sse({{"type","denied"},{"commands", p["commands"]}});
                }
                s->pending = nullptr;
                s->messages.push_back(json{{"role","user"},{"harness", true},{"content", tool_message(results, s->cwd)}});
                SESS->save(*s);
                // v1.0.1 — mesma blindagem de exceção do /api/chat
                try {
                    sse_turn(hp, req, b, true);
                } catch (const std::exception& e) {
                    log_crash("step", e.what());
                    try {
                        hp.sse({{"type","error"},{"message","erro interno no axiond durante o passo — o daemon segue vivo"}});
                        hp.sse({{"type","done"}});
                    } catch (...) {}
                } catch (...) {
                    log_crash("step", "exceção desconhecida");
                    try { hp.sse({{"type","done"}}); } catch (...) {}
                }
            }
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/stop") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            g_turn_stop = true;
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        if (starts_with(req.path, "/api/providers")) {
            handle_providers(hp, req);
            close_grace(sock); return;
        }
        // ---- wallpapers (v0.15): upload do celular → nuvem pessoal do Axion ----
        if (req.method == "GET" && req.path == "/api/wallpapers") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            hp.json_out(WALLS->list());
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/wallpaper") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            std::string name = "wallpaper";
            auto h = req.headers.find("x-filename");
            if (h != req.headers.end()) name = h->second;
            WallItem it;
            std::string err;
            if (!WALLS->add(name, req.body, &it, &err)) {
                hp.json_out({{"error", err}}, 400);
                close_grace(sock); return;
            }
            hp.json_out({{"id", it.id}, {"name", it.name}, {"mime", it.mime}, {"bytes", it.bytes},
                         {"url", "/wallpapers/" + it.file}});
            close_grace(sock); return;
        }
        if (req.method == "DELETE" && req.path == "/api/wallpaper") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            std::string id;
            for (auto& kv : split(req.query, '&')) if (starts_with(kv, "id=")) id = url_decode(kv.substr(3));
            if (!WALLS->del(id)) { hp.json_out({{"error", "wallpaper não encontrado"}}, 404); close_grace(sock); return; }
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        // ---- paleta de cores por visão (v0.15): o modelo de visão lê o wallpaper ----
        if (req.method == "POST" && req.path == "/api/vision/palette") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            json b2 = json::parse(req.body, nullptr, false);
            if (!b2.is_object()) b2 = json::object();
            std::string mime, b64;
            WallItem it;
            std::string wid = json_str(b2, "wallpaper_id", "");
            if (!wid.empty()) {
                if (!WALLS->item_by_id(wid, &it)) {
                    hp.json_out({{"error", "wallpaper não encontrado"}}, 404);
                    close_grace(sock); return;
                }
                mime = it.mime;
                b64 = base64_encode(file_slurp(CFG.axion_dir + "/wallpapers/" + it.file));
            } else {
                std::string du = json_str(b2, "data_url", "");
                size_t comma = du.find(";base64,");
                if (starts_with(du, "data:image/") && comma != std::string::npos) {
                    mime = du.substr(5, comma - 5);
                    b64 = du.substr(comma + 8);
                }
            }
            if (mime.empty() || b64.empty() || b64.size() > 18 * 1024 * 1024) {
                hp.json_out({{"error", "manda data_url (data:image/png;base64,…) ou wallpaper_id de um wallpaper"}}, 400);
                close_grace(sock); return;
            }
            std::string err, who;
            json pal = vision_palette(mime, b64, &err, &who);
            if (pal.is_null()) { hp.json_out({{"error", err}}, 502); close_grace(sock); return; }
            hp.json_out(json{{"ok", true}, {"model", who.empty() ? "?" : who},
                             {"nome", json_str(pal, "nome", "paleta")}, {"cores", pal["cores"]}});
            close_grace(sock); return;
        }
        // ---- prefs sincronizadas (v1.0): tema/wallpaper/cursor/persona iguais em todo device ----
        // ---------------- modelos locais (v1.2): catálogo + download + troca -----
        // Catálogo curado (não varre o HF): o que a gente testa. Downloader em
        // thread com progresso consultável; select grava a escolha.
        if (req.method == "GET" && req.path == "/api/models/catalog") {
            hp.json_out(json::parse(R"ax([
                {"id":"gemma-4-E2B-it","engine":"litert","file":"gemma-4-E2B-it.litertlm",
                 "name":"Gemma 4 E2B (LiteRT)","size_mb":2482,
                 "url":"https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
                 "desc":"O mais rápido no celular: GPU/NPU via LiteRT-LM. 2.3GB, visão e thinking mode."},
                {"id":"gemma-4-E2B-it-gpu","engine":"litert","file":"gemma-4-E2B-it-gpu.litertlm",
                 "name":"Gemma 4 E2B GPU (LiteRT)","size_mb":2387,
                 "url":"https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it-gpu.litertlm",
                 "desc":"Build específica pra GPU (MTP + KV int8): a mais rápida com delegate GPU ativo."},
                {"id":"qwen2.5-1.5b-instruct","engine":"llama","file":"qwen2.5-1.5b-instruct-q4_k_m.gguf",
                 "name":"Qwen2.5 1.5B (llama.cpp)","size_mb":1000,
                 "url":"https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
                 "desc":"O padrão de sempre: roda em qualquer coisa, CPU pura, 1GB."},
                {"id":"qwen2.5-0.5b-instruct","engine":"llama","file":"qwen2.5-0.5b-instruct-q4_k_m.gguf",
                 "name":"Qwen2.5 0.5B (llama.cpp)","size_mb":380,
                 "url":"https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
                 "desc":"Celular fraco: o 0.5B abre espaço pro site inteiro."}
            ])ax"));
            close_grace(sock); return;
        }
        if (req.method == "GET" && req.path == "/api/models/installed") {
            json arr = json::array();
            std::error_code ec;
            for (auto& e : std::filesystem::directory_iterator(CFG.axion_dir + "/models", ec)) {
                if (!e.is_regular_file()) continue;
                std::string f = e.path().filename().string();
                bool litert = f.size() > 8 && f.compare(f.size() - 8, 8, ".litertlm") == 0;
                bool gguf = f.size() > 5 && f.compare(f.size() - 5, 5, ".gguf") == 0;
                if (!litert && !gguf) continue;
                arr.push_back(json{{"file", f},
                                   {"engine", litert ? "litert" : "llama"},
                                   {"size", (uint64_t)e.file_size()},
                                   {"active", f == active_model_file()}});
            }
            hp.json_out({{"models", arr}, {"active", active_model_file()}, {"engine", AX_ENGINE.name()}});
            close_grace(sock); return;
        }
        if (req.method == "GET" && req.path == "/api/models/download") {
            std::lock_guard<std::mutex> lk(g_dl.m);
            hp.json_out(g_dl.snapshot());
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/models/download") {
            json b = json::parse(req.body, nullptr, false);
            std::string url = json_str(b, "url", ""), file = json_str(b, "file", "");
            uint64_t min_bytes = (uint64_t)json_int(b, "min_bytes", 100000000);
            if (url.empty() || file.empty()
                || file.find('/') != std::string::npos || file.find("..") != std::string::npos) {
                hp.json_out({{"error", "manda {\"url\", \"file\", \"min_bytes\"}"}}, 400);
                close_grace(sock); return;
            }
            {
                std::lock_guard<std::mutex> lk(g_dl.m);
                if (g_dl.running) { hp.json_out({{"error", "já existe um download rodando"}}, 409); close_grace(sock); return; }
                g_dl.running = true; g_dl.file = file; g_dl.got = 0; g_dl.total = 0;
                g_dl.error.clear(); g_dl.done = false;
            }
            std::thread([url, file, min_bytes]() {
                std::string cmd = "curl -L -C - --retry 8 --retry-all-errors --retry-delay 3 -o \""
                    + CFG.axion_dir + "/models/." + file + ".part\" \"" + url + "\" 2>/dev/null";
                int rc = std::system(cmd.c_str());
                std::string dst = CFG.axion_dir + "/models/" + file;
                std::string part = CFG.axion_dir + "/models/." + file + ".part";
                std::lock_guard<std::mutex> lk(g_dl.m);
                g_dl.running = false; g_dl.done = true;
                if (rc != 0) {
                    g_dl.error = "curl falhou (rc=" + std::to_string(rc) + ")";
                } else {
                    std::error_code ec;
                    uint64_t sz = std::filesystem::file_size(part, ec);
                    if (ec || sz < min_bytes) g_dl.error = "arquivo veio curto/corrompido";
                    else std::filesystem::rename(part, dst, ec);
                }
            }).detach();
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/models/select") {
            json b = json::parse(req.body, nullptr, false);
            std::string file = json_str(b, "file", "");
            if (file.find('/') != std::string::npos || file.find("..") != std::string::npos) {
                hp.json_out({{"error", "nome inválido"}}, 400); close_grace(sock); return;
            }
            std::string path = CFG.axion_dir + "/models/" + file;
            struct stat st;
            if (::stat(path.c_str(), &st) != 0) { hp.json_out({{"error", "modelo não instalado"}}, 404); close_grace(sock); return; }
            std::ofstream(CFG.axion_dir + "/model_choice.txt") << file;
            hp.json_out({{"ok", true}, {"file", file}, {"note", "reinicie o axiond pra ativar (bash start.sh)"}});
            close_grace(sock); return;
        }
        if (req.method == "GET" && req.path == "/api/prefs") {
            std::string who = "local";
            if (AUTH->active()) {
                int retry;
                std::string st = AUTH->check(req.key(), false, &who, &retry);
                if (st != "ok") {
                    hp.json_out({{"error", "faça login pra sincronizar"}, {"auth_required", true}}, 401);
                    close_grace(sock); return;
                }
            }
            if (who.empty()) who = "local";
            hp.json_out({{"user", who}, {"prefs", PREFS->get(who)}});
            close_grace(sock); return;
        }
        if (req.method == "PUT" && req.path == "/api/prefs") {
            std::string who = "local";
            if (AUTH->active()) {
                int retry;
                std::string st = AUTH->check(req.key(), false, &who, &retry);
                if (st != "ok") {
                    hp.json_out({{"error", "faça login pra sincronizar"}, {"auth_required", true}}, 401);
                    close_grace(sock); return;
                }
            }
            if (who.empty()) who = "local";
            json b = json::parse(req.body, nullptr, false);
            if (!b.is_object() || !b.contains("prefs") || !b["prefs"].is_object()) {
                hp.json_out({{"error", "manda {\"prefs\": { ... }}"}}, 400);
                close_grace(sock); return;
            }
            std::string err;
            if (!PREFS->put(who, b["prefs"], &err)) {
                hp.json_out({{"error", err}}, 400);
                close_grace(sock); return;
            }
            hp.json_out({{"ok", true}, {"user", who}});
            close_grace(sock); return;
        }
        // ---- cursores custom (v1.0): upload tipo wallpaper + CSS cursor:url() ----
        if (req.method == "GET" && req.path == "/api/cursors") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            hp.json_out(CURS->list());
            close_grace(sock); return;
        }
        if (req.method == "POST" && req.path == "/api/cursor") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            std::string name = "cursor";
            auto h = req.headers.find("x-filename");
            if (h != req.headers.end()) name = h->second;
            CursorItem it;
            std::string err;
            if (!CURS->add(name, req.body, &it, &err)) {
                hp.json_out({{"error", err}}, 400);
                close_grace(sock); return;
            }
            hp.json_out({{"id", it.id}, {"name", it.name}, {"mime", it.mime}, {"bytes", it.bytes},
                         {"url", "/cursors/" + it.file}});
            close_grace(sock); return;
        }
        if (req.method == "DELETE" && req.path == "/api/cursor") {
            if (!auth_ok(false)) { close_grace(sock); return; }
            std::string id;
            for (auto& kv : split(req.query, '&')) if (starts_with(kv, "id=")) id = url_decode(kv.substr(3));
            if (!CURS->del(id)) { hp.json_out({{"error", "cursor não encontrado"}}, 404); close_grace(sock); return; }
            hp.json_out({{"ok", true}});
            close_grace(sock); return;
        }
        hp.json_out({{"error","rota desconhecida"}}, 404);
        close_grace(sock); return;
    }

    // ---- /wallpapers/<arquivo> (v0.15): a imagem em si — ?key= autentica, pois <img>
    //      e background-image não mandam header ----
    if (starts_with(req.path, "/wallpapers/") && (req.method == "GET" || req.method == "HEAD")) {
        if (AUTH->active()) {
            std::string who;
            int retry;
            std::string st = AUTH->check(req.key(), false, &who, &retry);
            if (st != "ok") {
                hp.json_out({{"error", "faça login pra ver os wallpapers"}, {"auth_required", true}}, 401);
                close_grace(sock);
                return;
            }
        }
        std::string f = req.path.substr(strlen("/wallpapers/"));
        if (f.find("..") != std::string::npos || f.find('/') != std::string::npos || f.find('%') != std::string::npos) {
            hp.json_out({{"error", "arquivo estranho"}}, 404);
            close_grace(sock);
            return;
        }
        std::string full = WALLS->path_of_file(f);
        std::string data = full.empty() ? "" : file_slurp(full);
        if (data.empty()) { hp.json_out({{"error", "wallpaper não encontrado"}}, 404); close_grace(sock); return; }
        std::string ext = f.substr(f.rfind('.') + 1);
        const char* mime = ext == "png" ? "image/png" : (ext == "jpg" || ext == "jpeg") ? "image/jpeg" : "image/webp";
        std::vector<std::pair<std::string, std::string>> nh{{"Cache-Control", "public, max-age=86400"}};
        hp.header(200, mime, data.size(), nh);
        hp.send_raw(data);
        close_grace(sock);
        return;
    }

    // ---- /cursors/<arquivo> (v1.0): o PNG/SVG/.cur em si — ?key= autentica (CSS não manda header)
    if (starts_with(req.path, "/cursors/") && (req.method == "GET" || req.method == "HEAD")) {
        if (AUTH->active()) {
            std::string who;
            int retry;
            std::string st = AUTH->check(req.key(), false, &who, &retry);
            if (st != "ok") {
                hp.json_out({{"error", "faça login pra ver os cursores"}, {"auth_required", true}}, 401);
                close_grace(sock);
                return;
            }
        }
        std::string f = req.path.substr(strlen("/cursors/"));
        if (f.find("..") != std::string::npos || f.find('/') != std::string::npos || f.find('%') != std::string::npos) {
            hp.json_out({{"error", "arquivo estranho"}}, 404);
            close_grace(sock);
            return;
        }
        std::string full = CURS->path_of_file(f);
        std::string data = full.empty() ? "" : file_slurp(full);
        if (data.empty()) { hp.json_out({{"error", "cursor não encontrado"}}, 404); close_grace(sock); return; }
        std::string ext = f.substr(f.rfind('.') + 1);
        const char* mime = ext == "png" ? "image/png" : (ext == "jpg" || ext == "jpeg") ? "image/jpeg"
                         : ext == "webp" ? "image/webp" : ext == "svg" ? "image/svg+xml"
                         : ext == "ani" ? "image/x-ani" : "image/x-icon";
        std::vector<std::pair<std::string, std::string>> nh{{"Cache-Control", "public, max-age=86400"}};
        hp.header(200, mime, data.size(), nh);
        hp.send_raw(data);
        close_grace(sock);
        return;
    }

    // ---- estático (site Next) ----
    if (req.method == "GET" || req.method == "HEAD") {
        if (serve_static(hp, req)) { close_grace(sock); return; }
    }
    hp.json_out({{"error","rota desconhecida"}}, 404);
    close_grace(sock);
}

// ------------------------------------------------------------------ main
static void listener_loop(int port) {
    int srv = ax_socket(AF_INET, SOCK_STREAM, 0);
    if (srv < 0) { std::cerr << "socket falhou na porta " << port << "\n"; return; }
    int one = 1;
    ax_setsockopt(srv, SOL_SOCKET, SO_REUSEADDR, (const char*)&one, sizeof one);
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons((unsigned short)port);
    addr.sin_addr.s_addr = htonl(INADDR_ANY);      // 0.0.0.0 — todas as interfaces
    if (ax_bind(srv, &addr, sizeof addr) < 0) {
        std::cerr << "  porta " << port << " ocupada — pulando\n";
        return;
    }
    ax_listen(srv, 64);
    std::cout << "  ▸ http://0.0.0.0:" << port << "  (todas as interfaces)\n";
    while (!g_stop.load()) {
        ax_pollfd pfd{srv, AX_POLLIN, 0};
        int pr = ax_poll(&pfd, 1, 500);
        if (pr <= 0) continue;
        int c = ax_accept(srv);
        if (c < 0) continue;
        // v1.0.1 — higiene TCP: sem Nagle (token a token é minúsculo) e keepalive
        // CURTO (cliente morto é detectado em ~35s → o write falha → o turno
        // finaliza salvo, em vez de pendurar a sessão inteira).
        int on = 1;
        ax_setsockopt(c, IPPROTO_TCP, TCP_NODELAY, (const char*)&on, sizeof on);
        ax_setsockopt(c, SOL_SOCKET, SO_KEEPALIVE, (const char*)&on, sizeof on);
#ifdef _WIN32
        // keepalive curto no Windows: WSAIoctl com SIO_KEEPALIVE_VALS (não há TCP_KEEPIDLE)
        struct tcp_keepalive {
            unsigned long onoff, keepalivetime, keepaliveinterval;
        } ka{1, 15000, 5000};
        DWORD sent = 0;
        WinFd wf;
        if (fd_lookup(c, wf))
            WSAIoctl(wf.sock, SIO_KEEPALIVE_VALS, &ka, sizeof ka, nullptr, 0, &sent, nullptr, nullptr);
#else
        int ka_idle = 15, ka_int = 5, ka_cnt = 4;
        ax_setsockopt(c, IPPROTO_TCP, TCP_KEEPIDLE, (const char*)&ka_idle, sizeof ka_idle);
        ax_setsockopt(c, IPPROTO_TCP, TCP_KEEPINTVL, (const char*)&ka_int, sizeof ka_int);
        ax_setsockopt(c, IPPROTO_TCP, TCP_KEEPCNT, (const char*)&ka_cnt, sizeof ka_cnt);
#endif
        // v1.0.1 — ÚLTIMO recurso: exceção em QUALQUER rota derrubava o daemon
        // (std::terminate). Aqui ela morre sozinha, logada, socket limpo.
        std::thread([](int c2) {
            try {
                handle_conn(c2);
            } catch (const std::exception& e) {
                log_crash("conn", e.what());
                close_grace(c2);
            } catch (...) {
                log_crash("conn", "exceção desconhecida");
                close_grace(c2);
            }
        }, c).detach();
    }
    ax_close(srv);
}

// senha via terminal sem eco (cadastro de usuários pela CLI)
static std::string read_pass(const std::string& prompt) {
    std::cout << prompt << std::flush;
#ifdef _WIN32
    // Windows: eco do console via SetConsoleMode (termios não existe)
    HANDLE h = GetStdHandle(STD_INPUT_HANDLE);
    DWORD old_mode = 0;
    bool noecho = GetConsoleMode(h, &old_mode) != 0;
    if (noecho) SetConsoleMode(h, old_mode & ~(DWORD)ENABLE_ECHO_INPUT);
    std::string line;
    std::getline(std::cin, line);
    if (noecho) { SetConsoleMode(h, old_mode); std::cout << "\n"; }
#else
    termios oldt{};
    int fd = ::fileno(stdin);
    bool noecho = (::tcgetattr(fd, &oldt) == 0);
    if (noecho) {
        termios raw = oldt;
        raw.c_lflag &= ~(tcflag_t)ECHO;
        ::tcsetattr(fd, TCSANOW, &raw);
    }
    std::string line;
    std::getline(std::cin, line);
    if (noecho) {
        ::tcsetattr(fd, TCSANOW, &oldt);
        std::cout << "\n";
    }
#endif
    while (!line.empty() && (line.back() == '\r' || line.back() == '\n')) line.pop_back();
    return line;
}
static std::string g_user_cmd;   // "add:nome" | "passwd:nome" | "del:nome" | "list"

int main(int argc, char** argv) {
    ::srand((unsigned)::time(nullptr) ^ (unsigned)ax_getpid());
#ifdef _WIN32
    // Winsock é uma DLL: init obrigatório antes do primeiro socket. O console
    // precisa de UTF-8 também (o banner tem ▸ e acentos).
    WSADATA wsa{};
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        std::cerr << "AXION ERRO: Winsock não subiu\n";
        return 1;
    }
    SetConsoleOutputCP(CP_UTF8);
    SetConsoleCP(CP_UTF8);
    std::atexit([]{ WSACleanup(); });
#else
    std::signal(SIGPIPE, SIG_IGN);
    ::umask(077);   // providers.json/api_keys/sessions nascem fechados (0600)
#endif
#if AXION_LITERT_DYNAMIC
    g_exe_path = argc > 0 && argv[0] ? argv[0] : "";   // LiteRT: resolve o .so relativo ao axiond
#else
    (void)argc; (void)argv;   // sem LiteRT no pacote: main(argc, argv) fica sem uso aqui
#endif

    // ---- args ----
    std::string model_env = getenv_str("AXION_MODEL", "");
    for (int i = 1; i < argc; i++) {
        std::string a = argv[i];
        if (a == "--model" && i + 1 < argc) model_env = argv[++i];
        else if (a == "--version") {   // v1.1.2 — imprime a versão e sai (scripts/CI checam)
            std::cout << "axiond " << VERSION << " — Axion (C++17 + llama.cpp)\n";
            return 0;
        }
        else if (a == "--port" && i + 1 < argc) {
            for (auto& s2 : split(std::string(argv[++i]), ','))
                CFG.ports.push_back(atoi(s2.c_str()));
        }
        else if (a == "--threads" && i + 1 < argc) CFG.threads = atoi(argv[++i]);
        else if (a == "--ctx" && i + 1 < argc) CFG.ctx = atoi(argv[++i]);
        else if (a == "--ngl" && i + 1 < argc) CFG.n_gpu_layers = atoi(argv[++i]);
        else if (a == "--no-auth") CFG.auth = false;
        else if (a == "--add-user" && i + 1 < argc) g_user_cmd = "add:" + std::string(argv[++i]);
        else if (a == "--passwd" && i + 1 < argc)   g_user_cmd = "passwd:" + std::string(argv[++i]);
        else if (a == "--del-user" && i + 1 < argc) g_user_cmd = "del:" + std::string(argv[++i]);
        else if (a == "--list-users") g_user_cmd = "list";
        else if (a == "--site" && i + 1 < argc) CFG.site_dir = argv[++i];
        else if (a == "--axion-dir" && i + 1 < argc) CFG.axion_dir = argv[++i];
    }
    // ---- config default: ~/Axion (Windows: %USERPROFILE%\Axion) ----
    std::string home = ax_home();
    CFG.axion_dir = CFG.axion_dir.empty() ? getenv_str("AXION_DIR", home + "/Axion") : CFG.axion_dir;
#ifdef _WIN32
    // caminhos do Windows são \: o resto do código monta com "/" — converte
    for (auto& ch : CFG.axion_dir) if (ch == '\\') ch = '/';
#endif

    // ---- CLI de usuários: roda ANTES de carregar o modelo (não precisa de llama) ----
    if (!g_user_cmd.empty()) {
        USERS = new Users(CFG.axion_dir + "/users.json");
        std::string cmd = g_user_cmd.substr(0, g_user_cmd.find(':'));
        std::string name = cmd == "list" ? "" : g_user_cmd.substr(g_user_cmd.find(':') + 1);
        if (cmd == "list") {
            auto us = USERS->list();
            if (us.empty()) std::cout << "nenhum usuário ainda — crie: axiond --add-user SEU-NOME\n";
            for (auto& u : us)
                std::cout << "  " << u.name << (u.admin ? "  (admin)" : "") << "  criado " << u.created
                          << "  (1 req/" << u.limit_s << "s)\n";
            return 0;
        }
        if (cmd == "del") {
            std::string err;
            if (!USERS->del(name, &err)) { std::cerr << "ERRO: " << err << "\n"; return 1; }
            AUTH = new Auth(CFG.axion_dir + "/auth_tokens.json");
            int n = AUTH->revoke_user(name);
            std::cout << "usuário '" << name << "' removido (sessões revogadas: " << n << ")\n";
            return 0;
        }
        // add / passwd — senha pelo terminal SEM eco (termios). AXION_PASS (env) pula o
        // prompt: é como o COLD.sh cadastra no 1º run (a senha nunca vai em argv — o
        // /proc mostra — e não há "entrega de terminal" entre bash e axiond pra bugar)
        bool add = (cmd == "add");
        if (!add && !USERS->has(name)) { std::cerr << "ERRO: usuário '" << name << "' não existe\n"; return 1; }
        std::string pass, pass2;
        const char* pe = ::getenv("AXION_PASS");
        if (pe && *pe) {
            pass = pe;
            std::cout << "senha lida de AXION_PASS (ambiente) — " << pass.size() << " caracteres\n";
        } else {
            pass = read_pass(std::string(add ? "senha de '" : "nova senha de '") + name + "': ");
            pass2 = read_pass("de novo (confirma): ");
            if (pass != pass2) { std::cerr << "ERRO: as senhas não conferem\n"; return 1; }
        }
        std::string err;
        if (!USERS->set(name, pass, add, &err)) { std::cerr << "ERRO: " << err << "\n"; return 1; }
        if (add)
            std::cout << "usuário '" << name << "' criado em " << CFG.axion_dir << "/users.json\n"
                      << "o site agora pede esse usuário/senha pra entrar — adicione outro: axiond --add-user NOME\n";
        else {
            AUTH = new Auth(CFG.axion_dir + "/auth_tokens.json");
            AUTH->revoke_user(name);
            std::cout << "senha de '" << name << "' trocada (sessões dele revogadas — entre de novo no site)\n";
        }
        return 0;
    }

    if (CFG.ports.empty()) {
        for (auto& s2 : split(getenv_str("AXION_PORTS", "3000,3001,8080"), ',')) CFG.ports.push_back(atoi(s2.c_str()));
    }
    if (model_env.empty()) {
        // procura o GGUF em ~/Axion/models, axion_dl/gguf, ./
        const char* cands[] = {"/gguf/qwen2.5-1.5b-instruct-q4_k_m.gguf", "/models/qwen2.5-1.5b-instruct-q4_k_m.gguf"};
        for (auto* c : cands) {
            if (file_exists(CFG.axion_dir + c)) { model_env = CFG.axion_dir + c; break; }
        }
        if (model_env.empty() && getenv_str("AXION_GATEWAY", "") == "1") {
            // MODO GATEWAY: só provedores (Windows sem GGUF, ou Linux que não
            // quer modelo local). O site inteiro funciona — chat roteia pros
            // provedores; o "Axion local" responde aviso claro de que não há
            // motor local nesta instalação.
            CFG.model_path.clear();
        } else if (model_env.empty()) {
            std::cerr << "AXION ERRO: modelo GGUF não achado — use --model <caminho>\n"
                         "  (ou suba só com provedores: AXION_GATEWAY=1)\n";
            return 1;
        }
    }
    CFG.model_path = model_env;
    if (CFG.site_dir.empty()) CFG.site_dir = getenv_str("AXION_SITE", CFG.axion_dir + "/site");

    std::cout << R"(     _    ____  __  __
    / \  |  _ \| \/  |   Axion v)" << VERSION << R"( — axiond (C++)
   / _ \ | | | | |\/| |   llama.cpp embutido · SSE · terminal · memórias
  / ___ \| |_| | |  | |   host: 0.0.0.0 — público e privado ao mesmo tempo
 /_/   \_\____/|_|  |_|)" << "\n\n";

    std::cout << "modelo: " << CFG.model_path << "\n";
    std::cout << "site:   " << CFG.site_dir << (file_exists(CFG.site_dir + "/index.html") ? " ✓" : " (vazio?)") << "\n";

    // ---- subsystemas ----
    USERS = new Users(CFG.axion_dir + "/users.json");
    AUTH = new Auth(CFG.axion_dir + "/auth_tokens.json");
    AUTH->enabled_ = CFG.auth && getenv_str("AXION_AUTH", "1") != "0";
    SESS = new Sessions(CFG.axion_dir + "/sessions");
    MEM = new Memories(CFG.axion_dir + "/memories.db");
    PROVS = new ProviderStore();
    PROVS->init(CFG.axion_dir + "/providers.json");
    WALLS = new WallpaperStore();
    WALLS->init(CFG.axion_dir + "/wallpapers");
    PREFS = new PrefsStore();
    PREFS->init(CFG.axion_dir + "/prefs.json");
    CURS = new CursorStore();
    CURS->init(CFG.axion_dir + "/cursors");
    load_prompts();
    load_skills();            // ~/Axion/skills/*/SKILL.md (mcp.json é lazy, no primeiro turno code)

    // dispositivo real (Android via getprop; senão uname/Windows) — pro system prompt
    CFG.device = ax_host_device();
    std::cout << "aparelho: " << CFG.device << "\n";

    const bool gateway_mode = CFG.model_path.empty();   // sem motor local
    if (gateway_mode) {
        std::cout << "MODO GATEWAY: sem modelo local — o chat roteia pros provedores\n"
                     "  (provedores/chaves em " << CFG.axion_dir << "/providers.json — cadastre pelo site: Provedores)\n";
    } else {
        std::cout << "carregando modelo (" << (CFG.model_path.size() > 8
                  && CFG.model_path.compare(CFG.model_path.size() - 8, 8, ".litertlm") == 0
                      ? "LiteRT-LM · GPU quando disponível" : "llama.cpp") << ")...\n";
        double t0 = now_ts();
        if (!AX_ENGINE.init(CFG.model_path, CFG.threads, CFG.ctx, CFG.n_gpu_layers)) {
            std::cerr << "AXION ERRO: não conseguiu carregar o modelo\n";
            return 1;
        }
        std::cout << "pronto em " << std::round(now_ts() - t0) << "s · " << CFG.threads << " threads · ctx " << CFG.ctx << "\n";
    }

    if (!AUTH->enabled_) {
        std::cout << "  acesso: " << (USERS->count() ? "DESLIGADO (--no-auth)"
                                                    : "SEM USUÁRIOS — API aberta na rede! crie um acesso: axiond --add-user SEU-NOME")
                  << "\n";
    } else {
        std::cout << "  acesso: usuário + senha (";
        auto us = USERS->list();
        for (size_t i = 0; i < us.size(); i++) std::cout << (i ? ", " : "") << us[i].name;
        std::cout << ") — adicione: axiond --add-user NOME · troque senha: axiond --passwd NOME\n";
    }
    if (MEM->ok()) std::cout << "  memórias: ON (SQLite FTS5 — lembra entre chats)\n";
    std::cout << "  busca web 2.0: Bing/Wikipedia — lê as páginas e responde com citação\n";
    std::cout << "  gateway: " << PROVS->count() << " provedor(es) em ~/Axion/providers.json (0600)\n";
#ifdef _WIN32
    std::cout << "  /term: PowerShell de verdade via ConPTY (use com xterm.js)\n\n";
#else
    std::cout << "  /term: bash de verdade em PTY (use com xterm.js)\n\n";
#endif

    std::cout << "escutando em:\n";
    std::vector<std::thread> listeners;
    for (int port : CFG.ports) listeners.emplace_back(listener_loop, port);
    for (auto& t : listeners) t.join();
    std::cout << "até mais.\n";
    return 0;
}
