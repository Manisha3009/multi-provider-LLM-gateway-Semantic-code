import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Renders model output. react-markdown ignores raw HTML, so an answer cannot inject markup. */
export function Answer({ text }: { text: string }) {
  return (
    <div className="answer">
      <Markdown
        remarkPlugins={[remarkGfm]}
        // Remote images would let an answer make the browser call any address.
        disallowedElements={["img"]}
        components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer nofollow">{children}</a> }}
      >
        {text}
      </Markdown>
    </div>
  );
}
