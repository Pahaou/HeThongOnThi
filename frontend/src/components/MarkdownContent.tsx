import Markdown, { type Components } from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

export function MarkdownContent({
  children,
  components,
  className,
}: {
  children: string
  components?: Components
  className?: string
}) {
  return (
    <div className={className}>
      <Markdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
        {children}
      </Markdown>
    </div>
  )
}
