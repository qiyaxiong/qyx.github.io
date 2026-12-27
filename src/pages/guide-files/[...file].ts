import type { APIRoute, InferGetStaticPropsType } from 'astro'
import { downloadGuideAsset, getQiAgentGuide } from '@/lib/qi-agent-guide'

export const prerender = true

export async function getStaticPaths() {
  const guide = await getQiAgentGuide()
  return (guide?.assets ?? []).map((asset) => ({ params: { file: asset.file }, props: { asset } }))
}

type Props = InferGetStaticPropsType<typeof getStaticPaths>

export const GET: APIRoute<Props> = ({ props }) => downloadGuideAsset(props.asset)
