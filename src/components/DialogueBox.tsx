import { useEffect, useMemo, useState } from 'react';
import type { DialogueState } from '../types/game';
import { createPortraitDataUrl } from '../engine/characters/sprites';

interface DialogueBoxProps {
  dialogue: DialogueState;
  onAdvance: () => void;
  onClose: () => void;
}

export function DialogueBox({ dialogue, onAdvance, onClose }: DialogueBoxProps) {
  const fullText = dialogue.lines[dialogue.lineIndex] ?? '';
  const [visibleChars, setVisibleChars] = useState(0);

  const portraitUrl = useMemo(() => {
    const lineUrl = dialogue.linePortraitUrls?.[dialogue.lineIndex];
    if (lineUrl) return lineUrl;
    if (dialogue.portraitDataUrl) return dialogue.portraitDataUrl;
    if (!dialogue.spriteRole) return null;
    return createPortraitDataUrl(dialogue.spriteRole);
  }, [dialogue.linePortraitUrls, dialogue.lineIndex, dialogue.portraitDataUrl, dialogue.spriteRole]);

  useEffect(() => {
    setVisibleChars(0);
    if (!fullText) return;
    const id = window.setInterval(() => {
      setVisibleChars((prev) => {
        if (prev >= fullText.length) {
          clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, 22);
    return () => clearInterval(id);
  }, [fullText, dialogue.lineIndex, dialogue.speaker]);

  const isFinished = visibleChars >= fullText.length;
  const isLastLine = dialogue.lineIndex + 1 >= dialogue.lines.length;

  const handleContinue = () => {
    if (!isFinished) {
      setVisibleChars(fullText.length);
    } else {
      onAdvance();
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-4 sm:bottom-6 z-30 px-4 flex justify-center pointer-events-none">
      <div
        role="dialog"
        aria-label={`Hội thoại với ${dialogue.speaker}`}
        className="w-full max-w-2xl hd2d-panel rounded-sm p-4 sm:p-5 pointer-events-auto"
      >
        <div className="flex items-start gap-4">
          {portraitUrl && (
            <div
              style={{ backgroundColor: dialogue.portraitBg ?? '#1c345c' }}
              className={`w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-sm border-2 flex items-center justify-center overflow-hidden ${
                dialogue.isCompanion ? 'border-[#8fc1a2]' : 'border-[#d4af37]'
              }`}
            >
              <img
                src={portraitUrl}
                alt={dialogue.speaker}
                style={{ imageRendering: 'pixelated' }}
                className="w-14 h-14 sm:w-16 sm:h-16 object-contain"
              />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span
                  className={`text-base sm:text-lg font-bold ${
                    dialogue.isCompanion ? 'text-[#c8f0d4]' : 'text-[#f7d87c]'
                  }`}
                >
                  {dialogue.speaker}
                </span>
                <span className={`text-xs ${dialogue.isCompanion ? 'text-[#9ec5a8]' : 'text-[#9fc5df]'}`}>
                  {dialogue.role}
                </span>
              </div>
              <span className="text-xs text-[#cbb886] tabular-nums">
                {dialogue.lineIndex + 1}/{dialogue.lines.length}
              </span>
            </div>

            <p className="text-sm sm:text-base text-[#fbf6ea] leading-relaxed min-h-[3.2rem]">
              {fullText.slice(0, visibleChars)}
            </p>

            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onClose();
                }}
                className="hd2d-btn px-3 py-1 text-xs rounded-sm cursor-pointer"
              >
                Đóng (Esc)
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleContinue();
                }}
                className="hd2d-btn-primary px-4 py-1 text-xs sm:text-sm font-bold rounded-sm cursor-pointer"
              >
                {!isFinished ? 'Hiện hết' : isLastLine ? 'Kết thúc (E)' : 'Tiếp tục (E) ▸'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
