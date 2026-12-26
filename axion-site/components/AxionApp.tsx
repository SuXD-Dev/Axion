"use client";
/**
 * Casca do Axion. Tudo é client (a página é estática: não há Node em produção — quem
 * serve é o axiond). O estado da conversa mora num hook (useAxionChat) e cada pedaço da
 * tela é um componente; durante o streaming só a última mensagem re-renderiza.
 *
 * Camadas, de trás pra frente:  wallpaper  →  área da conversa  →  barra de topo e
 * compositor (vidro, por cima da rolagem)  →  gavetas e folhas  →  toast  →  portão.
 */
import { MotionConfig, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import Gate from "@/components/Gate";
import { CommandPalette, type PaletteAction } from "@/components/chat/CommandPalette";
import { CodeLog } from "@/components/chat/CodeLog";
import { Composer } from "@/components/chat/Composer";
import { LolFx } from "@/components/chat/LolFx";

/** marca <html data-lol="1"> enquanto o modo LOL está ativo (o CSS faz o resto) */
function LolAttr({ on }: { on: boolean }) {
  useEffect(() => {
    if (on) document.documentElement.dataset.lol = "1";
    else delete document.documentElement.dataset.lol;
    return () => {
      delete document.documentElement.dataset.lol;
    };
  }, [on]);
  return null;
}
import { MemoriesSheet } from "@/components/chat/MemoriesSheet";
import { MessageList } from "@/components/chat/MessageList";
import { Sidebar } from "@/components/chat/Sidebar";
import { TopBar } from "@/components/chat/TopBar";
import { Wallpaper } from "@/components/chat/Wallpaper";
import { ModelPicker } from "@/components/settings/ModelPicker";
import { SettingsSheet, type SettingsTab } from "@/components/settings/SettingsSheet";
import { GlassDefs } from "@/components/ui/GlassDefs";
import { SPRING } from "@/components/ui/Sheet";
import { Toast } from "@/components/ui/Toast";
import { useAxionChat } from "@/lib/chat/useAxionChat";
import { findModel, shortModel } from "@/lib/providers/types";
import { useProviders } from "@/lib/providers/useProviders";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";

export default function AxionApp() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <GlassDefs />
        <Shell />
      </MotionConfig>
    </ThemeProvider>
  );
}

const LOCAL_NOTE = "Axion é um modelo pequeno rodando local — pode errar; confira o que importa.";

function Splash() {
  return (
    <div className="splash" role="status" aria-label="Abrindo o Axion">
      <motion.div initial={{ opacity: 0, scale: 0.86 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING}>
        <AtomLogo size={88} spin />
      </motion.div>
    </div>
  );
}

function Shell() {
  const chat = useAxionChat();
  const inside = chat.auth === "ok";
  const providers = useProviders(inside);

  const [sideOpen, setSideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("appearance");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const closeSide = useCallback(() => setSideOpen(false), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const openSettings = useCallback((tab: SettingsTab = "appearance") => {
    setSideOpen(false);
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);
  const openMemories = useCallback(() => {
    setSideOpen(false);
    chat.setMemOpen(true);
  }, [chat.setMemOpen]);
  const openProviders = useCallback(() => openSettings("providers"), [openSettings]);
  // ações da paleta (Ctrl K) — fecham a paleta antes de rodar (o componente cuida)
  const paletteActions = useMemo<PaletteAction[]>(
    () => [
      { id: "new", label: "Nova conversa", hint: "", icon: "add_comment", run: () => chat.newChat() },
      { id: "work", label: "Modo Work", hint: chat.mode === "code" ? "ativo" : "terminal", icon: "keyboard", run: () => chat.setMode("code") },
      { id: "chat", label: "Modo Chat", hint: chat.mode === "chat" ? "ativo" : "padrão", icon: "chat_bubble", run: () => chat.setMode("chat") },
      { id: "mem", label: "Memórias", hint: "o que ele lembra", icon: "psychology", run: () => { setSideOpen(false); chat.setMemOpen(true); } },
      { id: "term", label: "/term — terminal livre", hint: "bash", icon: "terminal", run: () => { window.location.href = "/term"; } },
      { id: "set-models", label: "Ajustes · Modelos", hint: "", icon: "smart_toy", run: () => openSettings("models") },
      { id: "set-providers", label: "Ajustes · Provedores", hint: "", icon: "cloud", run: () => openSettings("providers") },
      { id: "set-appearance", label: "Ajustes · Aparência", hint: "", icon: "palette", run: () => openSettings("appearance") },
      { id: "set-general", label: "Ajustes · Geral", hint: "", icon: "settings", run: () => openSettings("general") },
    ],
    [chat.mode, chat.newChat, chat.setMode, chat.setMemOpen, openSettings],
  );

  // v1.3 Kurage: Ctrl K / ⌘ K abre a paleta de comandos — de qualquer lugar do app
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // v1.2 — deep-link: ?settings=models|providers|appearance|general abre os
  // Ajustes na aba certa (o ModelPicker do app Android e atalhos de chat usam)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tab = q.get("settings");
    if (tab === "models" || tab === "providers" || tab === "appearance" || tab === "general") {
      openSettings(tab);
      history.replaceState(null, "", window.location.pathname);
    }
  }, [openSettings]);

  // ---- quem responde ------------------------------------------------------
  // "local" = axiond · "auto" = o padrão da tarefa (roteamento no servidor) · "provedor/modelo"
  const ref = chat.gen.model;
  const routedRef =
    ref === "auto" ? (providers.state?.routing[chat.mode === "code" ? "code" : "chat"] ?? "local") : ref;
  const routed = findModel(providers.state, routedRef);
  const canThink = routed?.model.caps.reasoning === true;
  const label = (routed ? routed.model.label || shortModel(routed.model.id) : "") || "Local";
  const modelLabel = ref === "local" ? "Local" : ref === "auto" ? "Auto" : label;

  // o modelo salvo pode ter sumido (provedor removido, servidor antigo): volta pro local
  const gone = ref !== "local" && ref !== "auto" && providers.loaded && !routed;
  useEffect(() => {
    if (!gone) return;
    chat.setGen({ model: "local" });
    chat.showToast("o modelo escolhido não está mais disponível — voltando pro Axion local");
  }, [gone, chat.setGen, chat.showToast]);

  // "pensar" só existe para modelos que raciocinam: trocou o modelo, o toggle acompanha
  useEffect(() => {
    if (chat.gen.think && !canThink) chat.setGen({ think: false });
  }, [chat.gen.think, canThink, chat.setGen]);

  const disclaimer = useMemo(() => {
    if (routed) {
      const who = `${routed.provider.name} · ${label}`;
      return ref === "auto"
        ? `Automático — responde ${who}. Pode errar; confira o que importa.`
        : `${who} — a chave fica só no servidor. Pode errar; confira o que importa.`;
    }
    if (ref === "auto") return "Automático — responde o Axion local. " + LOCAL_NOTE;
    return LOCAL_NOTE;
  }, [ref, routed, label]);

  const copy = useCallback(
    (text: string) => {
      navigator.clipboard?.writeText(text).then(
        () => chat.showToast("copiado ✓"),
        () => chat.showToast("não deu pra copiar"),
      );
    },
    [chat.showToast],
  );

  return (
    <div className="chat-scope relative flex h-[100dvh] w-full overflow-hidden">
      <Wallpaper />
      {/* v1.3 Kurage: o mar de águas-vivas É o fundo — no modo Work ele acorda sozinho
          (evento "axion-workmode"). Sem overlays ASCII por cima: uma linguagem só. */}
      {/* modo LOL: emojis de risada sobem + matiz levemente alterado */}
      <LolFx on={chat.mode === "lol"} />
      <LolAttr on={chat.mode === "lol"} />

      <Sidebar
        open={sideOpen}
        onClose={closeSide}
        whoami={chat.whoami}
        health={chat.health}
        sessions={chat.sessions}
        sid={chat.sid}
        onNew={chat.newChat}
        onOpen={chat.openSession}
        onDelete={chat.delSession}
        onMemories={openMemories}
        onPalette={() => setPaletteOpen(true)}
      />

      <main className="relative min-w-0 flex-1">
        <MessageList
          chatRef={chat.chatRef}
          greet={chat.greet}
          msgs={chat.msgs}
          streaming={chat.streaming}
          errBubble={chat.errBubble}
          onPickChip={(c) => {
            if (c.ag) chat.setMode("code");
            chat.send(c.q);
          }}
          onDemoCard={chat.demoCard}
          onCardAction={chat.sendCardAction}
          onCopy={copy}
        />
        <TopBar
          whoami={chat.whoami}
          health={chat.health}
          searchHint={chat.searchHint}
          sideOpen={sideOpen}
          logsOn={chat.termOpen}
          mode={chat.mode}
          onMenu={() => setSideOpen((v) => !v)}
          onLogs={() => chat.setTermOpen((v) => !v)}
          onSettings={() => openSettings()}
        />
        <CodeLog
          open={chat.termOpen}
          tlog={chat.tlog}
          cwd={chat.cwd}
          pending={chat.pending}
          auto={chat.gen.auto}
          onAuto={(v) => chat.setGen({ auto: v })}
          onClose={() => chat.setTermOpen(false)}
          onClear={() => chat.setTlog([])}
          onApprove={chat.approve}
        />
        <Composer
          input={chat.input}
          onInput={chat.setInput}
          onSend={() => chat.send()}
          onStop={chat.stopGen}
          streaming={chat.streaming}
          mode={chat.mode}
          onMode={chat.setMode}
          gen={chat.gen}
          onGen={chat.setGen}
          modelLabel={modelLabel}
          onPickModel={() => setPickerOpen(true)}
          canThink={canThink}
          disclaimer={disclaimer}
        />
      </main>

      <MemoriesSheet
        open={chat.memOpen}
        onClose={() => chat.setMemOpen(false)}
        list={chat.memList}
        search={chat.memSearch}
        onSearch={chat.setMemSearch}
        onAdd={chat.addMem}
        onDelete={chat.delMem}
      />
      <ModelPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        value={ref}
        onPick={(m) => chat.setGen({ model: m })}
        health={chat.health}
        state={providers.state}
        onManage={() => {
          setPickerOpen(false);
          openProviders();
        }}
      />
      <SettingsSheet
        open={settingsOpen}
        tab={settingsTab}
        onTab={setSettingsTab}
        onClose={closeSettings}
        health={chat.health}
        gen={chat.gen}
        onGen={chat.setGen}
        providers={providers}
        user={chat.whoami}
        onLogout={() => void chat.logout()}
        onError={chat.showToast}
        onToast={chat.showToast}
      />
      <Toast message={chat.toast} />

      {/* v1.3 Kurage: a paleta de comandos — ações + conversas recentes (Ctrl K) */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
        sessions={chat.sessions}
        sid={chat.sid}
        onOpenSession={(id) => chat.openSession(id)}
      />

      {chat.auth === "checking" && <Splash />}
      {chat.auth === "open" && <Gate onLogin={chat.unlock} />}
      <span role="status" className="sr-only">
        {chat.announce}
      </span>
    </div>
  );
}
