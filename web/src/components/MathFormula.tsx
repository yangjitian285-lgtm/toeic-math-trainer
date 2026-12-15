import katex from 'katex';
import 'katex/dist/katex.min.css';

export function MathFormula({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = katex.renderToString(tex, {
    displayMode: block,
    throwOnError: false,
    strict: false,
  });
  if (block) {
    return <div className="formula-block" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
