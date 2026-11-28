"use client";
/**
 * Memórias — folha com busca, adição direta (campo + "guardar", nada de prompt())
 * e "esquecer" por item.
 */
import { useMemo, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/ui/Sheet";
import type { Memory } from "@/lib/chat/useAxionChat";

export function MemoriesSheet({
  open,
  onClose,
  list,
  search,
  onSearch,
  onAdd,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  list: Memory[];
  search: string;
  onSearch: (v: string) => void;
  onAdd: (text: string) => void;
  onDelete: (id: number) => void;
}) {
  const [draft, setDraft] = useState("");
  const q = search.trim().toLowerCase();
  const filtered = useMemo(() => list.filter((m) => !q || m.text.toLowerCase().includes(q)), [list, q]);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    onAdd(t);
    setDraft("");
  };

  return (
    <Sheet open={open} onClose={onClose} title="Memórias" icon="psychology" wide>
      <p className="t-sm -mt-1 mb-3" style={{ color: "var(--mut)" }}>
        o que o Axion lembra entre TODOS os chats
      </p>
      <form className="mb-2.5 flex gap-2" onSubmit={add}>
        <input
          className="input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="novo fato (ex: 'uso Gentoo no A57')"
          aria-label="Novo fato para o Axion lembrar"
        />
        <button type="submit" className="btn btn-primary shrink-0" disabled={!draft.trim()}>
          <Icon name="add" size={16} weight={700} />
          guardar
        </button>
      </form>
      <input
        className="input mb-3"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder="buscar nas memórias…"
        aria-label="Buscar nas memórias"
        type="search"
      />
      <div className="flex flex-col gap-2">
        {filtered.length === 0 && (
          <div className="py-8 text-center text-[13.5px]" style={{ color: "var(--mut)" }}>
            {list.length === 0 ? (
              <>
                nada guardado ainda — conte algo importante num chat
                <br />
                (ex: "meu nome é suxd, uso Gentoo") e o Axion lembra nos outros.
              </>
            ) : (
              <>nada encontrado para "{search}"</>
            )}
          </div>
        )}
        {filtered.map((m) => (
          <div key={m.id} className="mem-chip flex items-start gap-2">
            <span className="flex-1">{m.text}</span>
            <button type="button" className="btn btn-danger btn-sm shrink-0" onClick={() => onDelete(m.id)} title="esquecer">
              esquecer
            </button>
          </div>
        ))}
      </div>
      <div className="mt-3 border-t pt-2.5 text-right text-[11.5px]" style={{ color: "var(--mut)", borderColor: "var(--line)" }}>
        {list.length} memória(s) · SQLite FTS5 · extração automática nas conversas
      </div>
    </Sheet>
  );
}
