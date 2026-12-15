"use client";

import { Fragment } from "react";
import { parseChatBlocks, type InlineRun } from "@/lib/chatHelpers";

function renderInlineRuns(runs: InlineRun[]) {
  return runs.map((run, idx) =>
    run.type === "strong" ? (
      <strong key={idx} className="font-semibold text-ink">
        {run.text}
      </strong>
    ) : (
      <Fragment key={idx}>{run.text}</Fragment>
    ),
  );
}

interface ChatFormattedTextProps {
  content: string;
}

export function ChatFormattedText({ content }: ChatFormattedTextProps) {
  const blocks = parseChatBlocks(content);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2 text-left text-[15px] leading-[23px] text-ink">
      {blocks.map((block, idx) => {
        if (block.type === "unordered-list") {
          return (
            <ul
              key={idx}
              className="space-y-1.5 pl-4 list-disc marker:text-accent"
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineRuns(item)}</li>
              ))}
            </ul>
          );
        }

        if (block.type === "ordered-list") {
          return (
            <ol
              key={idx}
              className="space-y-1.5 pl-5 list-decimal marker:font-mono marker:text-[13px] marker:text-ink-soft"
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineRuns(item)}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={idx}>
            {block.lines.map((line, lineIdx) => (
              <Fragment key={lineIdx}>
                {lineIdx > 0 ? <br /> : null}
                {renderInlineRuns(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
