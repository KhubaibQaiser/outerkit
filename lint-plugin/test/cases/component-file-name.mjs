const named = (filename, code) => ({ filename, code })

const misnamed = (filename, name, expected, code) => ({
  filename,
  code,
  errors: [{ messageId: 'name', data: { name, expected } }],
})

const card = 'export function ContactCard() { return null }'

export const valid = [
  named('src/contact-card.tsx', card),
  named('contact-card.jsx', card),
  named('contact-card.js', card),
  named('contact-card.native.tsx', card),
  named('contact-card.ios.tsx', card),
  named('contact-card.android.tsx', card),
  named('url-input.tsx', 'export const URLInput = () => null'),
  named('step2-form.tsx', 'export const Step2Form = () => null'),
  named('contact-list.tsx', 'const Row = () => null\nexport const ContactList = () => null'),
  named('use-contact-card.tsx', card),
  named('factory.ts', card),
  named('wrong.test.tsx', card),
  named('wrong.spec.tsx', card),
  named('wrong.config.tsx', card),
  named('types.d.ts', 'declare function ContactCard(): null'),
  named('types.tsx', 'export const MAX = 3'),
  named('other.tsx', 'export default () => null'),
  ...[
    'page', 'layout', 'loading', 'error', 'not-found', 'forbidden', 'unauthorized', 'global-error', 'template',
    'default', 'opengraph-image', 'twitter-image', 'icon', 'apple-icon', 'sitemap', 'robots', 'manifest',
  ].map((file) => named(`app/${file}.tsx`, card)),
]

export const invalid = [
  misnamed('src/card.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('ContactCard.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('contactcard.jsx', 'ContactCard', 'contact-card.jsx', card),
  misnamed('card.js', 'ContactCard', 'contact-card.js', card),
  misnamed('card.native.tsx', 'ContactCard', 'contact-card.native.tsx', card),
  misnamed('contact-card.web-only.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('rows.tsx', 'Row', 'row.tsx', 'const Row = () => null\nconst Cell = () => null'),
  misnamed('button.tsx', 'IconButton', 'icon-button.tsx', 'export default memo(function X() {})\nexport const IconButton = memo(X)'),
]
