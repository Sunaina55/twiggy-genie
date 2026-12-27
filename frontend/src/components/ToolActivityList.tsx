import { useState } from "react";
import { Check, ChevronDown, ChevronRight, AlertCircle, Loader2 } from "lucide-react";
import type { ToolActivity } from "../types";
import { formatToolAction } from "../lib/format";

type ToolActivityListProps = {
  tools: ToolActivity[];
};

export function ToolActivityList({ tools }: ToolActivityListProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (tools.length === 0) return null;

  const toggle = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className="mb-3 rounded-2xl border border-[#EFE4D6] bg-[#FFFBF6] px-2.5 py-2"
      aria-label="MCP tool activity"
    >
      <p className="px-1 pb-1 text-[10px] font-medium tracking-wide text-[#6B6259]/75">
        Activity · expand for details
      </p>
      <div className="divide-y divide-[#EFE4D6]/70">
        {tools.map((tool) => {
          const isOpen = Boolean(expanded[tool.toolCallId]);
          return (
            <div key={tool.toolCallId} className="py-1 first:pt-0.5 last:pb-0.5">
              <button
                type="button"
                onClick={() => toggle(tool.toolCallId)}
                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-xs transition-colors hover:bg-[#FBF1E4]/70 cursor-pointer"
              >
                {tool.status === "running" ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#E85D32]" />
                ) : tool.status === "error" || tool.isError ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#B43D2C]" />
                ) : (
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#819B83]/20 text-[#49634B]">
                    <Check className="h-2.5 w-2.5 stroke-[2.8]" />
                  </span>
                )}

                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#252321]/85">
                  {formatToolAction(tool.toolName, tool.input)}
                </span>

                <code className="hidden sm:inline-block rounded-md bg-white/90 px-1.5 py-0.5 font-mono text-[10px] text-[#6B6259] border border-[#EFE4D6]">
                  {tool.toolName}
                </code>

                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6B6259]/70" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#6B6259]/70" />
                )}
              </button>

              {isOpen && (
                <div className="mt-1.5 mb-1 mx-1.5 space-y-2 rounded-xl border border-[#EFE4D6] bg-white p-2.5 text-[11px]">
                  <div className="sm:hidden">
                    <span className="text-[#6B6259]">Tool: </span>
                    <code className="rounded bg-[#FFF9F2] px-1 py-0.5 font-mono text-[10px] border border-[#EFE4D6]">
                      {tool.toolName}
                    </code>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B6259]/80">
                      Request Input
                    </p>
                    <pre className="max-h-32 overflow-auto scrollbar-thin rounded-lg bg-[#FFF9F2]/80 p-2 font-mono text-[10px] leading-relaxed text-[#252321]/85 border border-[#EFE4D6]">
                      {JSON.stringify(tool.input ?? {}, null, 2)}
                    </pre>
                  </div>
                  {tool.output !== undefined && (
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B6259]/80">
                        {tool.isError ? "Tool Error" : "Raw Tool Result"}
                      </p>
                      <pre className="max-h-44 overflow-auto scrollbar-thin rounded-lg bg-[#FFF9F2]/80 p-2 font-mono text-[10px] leading-relaxed text-[#252321]/85 border border-[#EFE4D6]">
                        {JSON.stringify(tool.output, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
