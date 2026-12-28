import { useEffect, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { python } from "@codemirror/lang-python";
import { oneDark } from "@codemirror/theme-one-dark";
import { Save } from "lucide-react";

interface CodeEditorPaneProps {
  code: string;
  onSave: (newCode: string) => void;
  saving: boolean;
  path: string | null;
}

export function CodeEditorPane({ code, onSave, saving, path }: CodeEditorPaneProps) {
  const [draft, setDraft] = useState(code);
  const dirty = draft !== code;

  useEffect(() => {
    setDraft(code);
  }, [code, path]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (path && draft !== code) {
          onSave(draft);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [draft, code, path, onSave]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#282c34]">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-700 bg-[#21252b] px-3 py-1.5 text-xs text-slate-200">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px]">{path ?? "No file"}</span>
          {dirty && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              Chưa lưu
            </span>
          )}
        </div>
        <button
          onClick={() => onSave(draft)}
          disabled={!path || !dirty || saving}
          className="flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          <Save className="h-3 w-3" />
          Save &amp; Sync (Ctrl+S)
        </button>
      </div>
      <div className="studio-scroll flex-1 overflow-auto">
        <CodeMirror
          value={draft}
          height="100%"
          theme={oneDark}
          extensions={[python()]}
          onChange={(val) => setDraft(val)}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: true,
          }}
        />
      </div>
    </div>
  );
}
