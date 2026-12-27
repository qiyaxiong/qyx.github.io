import assert from 'node:assert/strict'
import test from 'node:test'

import { downloadGuideAsset, prepareGuide } from '../src/lib/qi-agent-guide.ts'

const id = 'fe572512-8f13-45af-9130-e6fef30a11d7'
const host = 'https://prod-files-secure.s3.us-west-2.amazonaws.com'
const png = host + '/space/' + id + '/session.png?X-Amz-Signature=temporary'
const zip = png.replace('session.png', 'qi-agent-01-12.zip')

test('prerendered guide keeps links and code but serves files without expiring credentials', () => {
  const other = '[source](https://github.com/example/file.zip)'
  const example = '`![sample](' + host + '/space/' + id + '/example.png)`'
  const guide = prepareGuide(
    [
      '![Session](' + png + ')',
      '[Download](' + zip + ')',
      '![Again](' + png + ')',
      other,
      example
    ].join('\n\n')
  )
  assert.deepEqual(
    guide.assets.map((item) => item.url),
    [png, zip]
  )
  assert.ok(guide.markdown.includes('![Session](/guide-files/' + id + '/session.png)'))
  assert.ok(guide.markdown.includes('[Download](/guide-files/' + id + '/qi-agent-01-12.zip)'))
  assert.ok(guide.markdown.includes(other))
  assert.ok(guide.markdown.includes(example))
  assert.ok(!guide.markdown.includes('X-Amz-Signature'))
  assert.equal(prepareGuide(guide.markdown).markdown, guide.markdown)
})

test('external links are never scheduled as build downloads', () => {
  const spoofed = png.replace(host, host + '.example.org')
  const guide = prepareGuide('[link](' + spoofed + ')\n\n![external](https://example.org/foo.png)')
  assert.equal(guide.assets.length, 0)
})

test('a failed download aborts publication without printing the signed URL', async () => {
  const [asset] = prepareGuide('[Download](' + zip + ')').assets
  await assert.rejects(
    downloadGuideAsset(asset, async () => new Response(null, { status: 403 })),
    (error: Error) => error.message.includes('403') && !error.message.includes('temporary')
  )
})

test('downloads preserve exact archive bytes and reject redirects', async () => {
  const [asset] = prepareGuide('[Download](' + zip + ')').assets
  const bytes = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0xff])
  const response = await downloadGuideAsset(asset, async (url, options) => {
    assert.equal(url, zip)
    assert.equal(options?.redirect, 'error')
    return new Response(bytes)
  })
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes)
})

test('nested links, repeated uploads and code examples keep separate identities', () => {
  const another = png.replace(id, '07049246-bee9-46f4-9c04-8cf1f4d09448')
  const example = '`![Do not rewrite](' + png + ')`'
  const guide = prepareGuide(
    '[![View](' + png + ')](' + zip + ')\n\n![Other](' + another + ')\n\n' + example
  )
  assert.equal(guide.assets.length, 3)
  assert.ok(
    guide.markdown.includes(
      '[![View](/guide-files/' + id + '/session.png)](/guide-files/' + id + '/qi-agent-01-12.zip)'
    )
  )
  assert.ok(guide.markdown.includes(example))
})

test('upload links that cannot be published durably stop prerendering', () => {
  assert.throws(
    () => prepareGuide('![changed](' + png.replace('session.png', 'photo.unknown') + ')'),
    /Unsupported Notion attachment/
  )
})
