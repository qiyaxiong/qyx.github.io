import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'

const slug = 'qi-agent-3-reliable-task-kernel'
const notionOrigin = 'https://prod-files-secure.s3.us-west-2.amazonaws.com'

type GuideAsset = { file: string; url: string }

export function prepareGuide(markdown: string) {
  const assets = new Map<string, GuideAsset>()
  const tree = unified().use(remarkParse).parse(markdown)
  const edits: { start: number; end: number; file: string }[] = []

  visit(tree, (node) => {
    if (node.type !== 'image' && node.type !== 'link') return
    if (!node.url.startsWith(notionOrigin + '/')) return
    const url = new URL(node.url)
    // 用上传文件的 ID 区分同名附件，签名更新不改变公开地址。
    const file = url.pathname.match(/^\/[^/]+\/([a-f0-9-]{36}\/[\w.-]+\.(?:png|zip))$/i)?.[1]
    if (!file || !url.searchParams.has('X-Amz-Signature')) {
      throw new Error('Unsupported Notion attachment in Qi-Agent guide')
    }

    const start = node.position?.start.offset
    const end = node.position?.end.offset
    const at = markdown.lastIndexOf(node.url, end)
    if (start === undefined || end === undefined || at < start || at + node.url.length > end) {
      throw new Error('Cannot locate Notion attachment in Qi-Agent guide')
    }
    assets.set(file, { file, url: node.url })
    edits.push({ start: at, end: at + node.url.length, file })
  })
  for (const { start, end, file } of edits.sort((a, b) => b.start - a.start)) {
    markdown = markdown.slice(0, start) + '/guide-files/' + file + markdown.slice(end)
  }
  return { markdown, assets: [...assets.values()] }
}

export async function getQiAgentGuide() {
  const { getNotionPosts, getNotionPageContent } = await import('./notion')
  const post = (await getNotionPosts()).find((post) => post.lang === 'zh' && post.slug === slug)
  if (!post) return
  return { id: slug, ...prepareGuide(await getNotionPageContent(post.sourcePageId)) }
}

export async function downloadGuideAsset(asset: GuideAsset, request = fetch) {
  const response = await request(asset.url, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000)
  })
  if (response.status !== 200 || !response.body) {
    throw new Error(`Guide attachment ${asset.file} returned HTTP ${response.status}`)
  }
  return new Response(response.body, {
    headers: { 'Content-Type': asset.file.endsWith('.zip') ? 'application/zip' : 'image/png' }
  })
}
