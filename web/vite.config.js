import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'
import { defineConfig } from 'vite'

const strategyFile = fileURLToPath(new URL('../Algo.md', import.meta.url))
const markdown = new MarkdownIt()

export default defineConfig({
  build: { rollupOptions: { input: ['index.html', 'matching.html'] } },
  plugins: [{
    name: 'matching-strategy',
    transformIndexHtml(html, context) {
      if (!context.filename.endsWith('matching.html')) return html
      const tokens = markdown.parse(readFileSync(strategyFile, 'utf8'), {})
      const sections = []
      for (const [index, token] of tokens.entries()) {
        if (token.type !== 'heading_open' || token.tag !== 'h2') continue
        const id = `section-${sections.length + 1}`
        token.attrSet('id', id)
        sections.push(`<a href="#${id}">${markdown.utils.escapeHtml(tokens[index + 1].content)}</a>`)
      }
      return html
        .replace('<!-- sections -->', () => sections.join(''))
        .replace('<!-- strategy -->', () => markdown.renderer.render(tokens, markdown.options, {}))
    },
  }],
  esbuild: { jsx: 'automatic' },
  server: { proxy: { '/api': 'http://localhost:8080' } },
})
