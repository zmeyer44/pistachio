import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import type { WhatsNewArt } from "../../whats-new/types";
import { Button } from "../ui/button";
import { useWhatsNew } from "./model";

/**
 * "What's new" over the page (`overlay: "whats-new"`): what the release the
 * person has just restarted into brings, one feature at a time. App.tsx
 * raises it once after an update (lib/whats-new.ts says when), and Settings →
 * About raises it when asked.
 *
 * Each feature is a stage over its words: the stage is the feature's own
 * picture or scene (whats-new/types.ts), the words a heading and a sentence.
 * The card keeps its size from one feature to the next, so the buttons hold
 * still under the pointer.
 */
export function WhatsNew() {
  const model = useWhatsNew();
  const { features, index } = model;
  const feature = features?.[index];
  // Nothing is drawn until there is something to say: no empty card, no backdrop on its own.
  if (features === null || feature === undefined) return null;
  const last = index === features.length - 1;

  return (
    // (A flex box and an auto margin, not a centred grid: in a hole shorter than the card the backdrop then scrolls
    // from the card's top, where a grid would cut it off.)
    <div className="animate-backdrop-in absolute inset-0 z-30 flex overflow-y-auto rounded-md bg-[oklch(0_0_0/0.28)] p-5" data-testid="whats-new-backdrop">
      <div
        ref={model.dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        aria-describedby="whats-new-body"
        data-testid="whats-new"
        data-feature={feature.id}
        data-version={feature.version}
        tabIndex={-1}
        style={model.armed ? undefined : { pointerEvents: "none" }}
        className="animate-overlay-in relative m-auto w-full max-w-[520px] shrink-0 overflow-hidden rounded-xl bg-background-100 text-gray-1000 shadow-modal outline-none"
      >
        <div className="relative aspect-[26/15] overflow-hidden bg-gray-100" data-testid="whats-new-stage">
          <div key={feature.key} className="whats-new-move absolute inset-0" data-direction={model.direction}>
            <Art art={feature.art} />
          </div>
        </div>
        <Button
          variant="tertiary"
          size="sm"
          shape="circle"
          svgOnly
          aria-label="Close"
          title="Close"
          onClick={model.close}
          data-testid="whats-new-close"
          className="absolute top-3 right-3 bg-background-100/70 text-gray-900 backdrop-blur-sm hover:bg-background-100 hover:text-gray-1000"
        >
          <X />
        </Button>

        <div className="px-7 pt-5 pb-6">
          <div key={feature.key} className="whats-new-move" data-direction={model.direction} aria-live="polite">
            <p className="flex items-center gap-2 text-label-12 text-gray-900">
              What’s new
              <span className="rounded-full bg-gray-100 px-2 py-0.5 font-mono tabular-nums">{feature.version}</span>
            </p>
            <h2 id="whats-new-title" className="mt-2.5 text-heading-20 text-balance">
              {feature.title}
            </h2>
            {/* Three lines' room whatever the feature says, so the card does not breathe as it is paged through. */}
            <p id="whats-new-body" className="mt-2 min-h-15 text-copy-14 text-pretty text-gray-900">
              {feature.body}
            </p>
          </div>

          <div className="mt-5 flex items-center justify-between gap-4">
            {features.length > 1 ? (
              <ol className="flex items-center gap-1" aria-label="Features">
                {features.map((each, at) => (
                  <li key={each.key} className="flex">
                    <button
                      type="button"
                      aria-label={`${at + 1} of ${features.length}: ${each.title}`}
                      aria-current={at === index ? "step" : undefined}
                      onClick={() => model.go(at)}
                      className="group grid h-6 cursor-pointer place-items-center rounded-sm px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          "block h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out",
                          at === index ? "w-4 bg-gray-1000" : "w-1.5 bg-alpha-500 group-hover:bg-alpha-700",
                        )}
                      />
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {index > 0 ? (
                <Button variant="secondary" size="sm" onClick={model.back} data-testid="whats-new-back">
                  Back
                </Button>
              ) : null}
              <Button size="sm" onClick={model.next} data-testid="whats-new-next" className="min-w-16">
                {last ? "Done" : "Next"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A feature's stage: its picture (the dark one in a dark window, when it has one) or its scene. */
function Art({ art }: { art: WhatsNewArt }) {
  if (art.kind === "scene") {
    // A scene shows the feature; its words are beside it, so it is not read out a second time.
    return (
      <div className="size-full" aria-hidden="true">
        <art.Scene />
      </div>
    );
  }
  const fit = art.fit === "cover" ? "object-cover" : "object-contain";
  return (
    <>
      <img src={art.src} alt={art.alt} draggable={false} className={cn("size-full select-none", fit, art.dark !== null && "whats-new-art-light")} />
      {art.dark === null ? null : <img src={art.dark} alt={art.alt} draggable={false} className={cn("whats-new-art-dark size-full select-none", fit)} />}
    </>
  );
}
