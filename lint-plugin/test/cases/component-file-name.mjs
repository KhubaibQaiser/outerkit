const named = (filename, code) => ({ filename, code })

const misnamed = (filename, name, expected, code) => ({
  filename,
  code,
  errors: [{ messageId: 'name', data: { name, expected } }],
})

const card = 'export function ContactCard() { return null }'
const route = 'export default function ContactCard() { return null }'
const of = (name) => `export const ${name} = () => null`
const helper = 'export function Fallback() { return null }'

const nextFiles = [
  'page', 'layout', 'loading', 'error', 'not-found', 'forbidden', 'unauthorized', 'global-error', 'global-not-found',
  'template', 'default', 'opengraph-image', 'twitter-image', 'icon', 'apple-icon', 'sitemap', 'robots', 'manifest',
]

const routeFiles = ['_layout', 'index', 'users/[id]', '+not-found', '+html', 'settings']

export const valid = [
  named('src/contact-card.tsx', card),
  named('contact-card.jsx', card),
  named('contact-card.js', card),
  named('contact-card.native.tsx', card),
  named('contact-card.ios.tsx', card),
  named('contact-card.android.tsx', card),
  named('contact-card.web.tsx', card),
  named('url-input.tsx', of('URLInput')),
  named('step2-form.tsx', of('Step2Form')),
  named('git-hub-link.tsx', of('GitHubLink')),
  named('github-link.tsx', of('GitHubLink')),
  named('o-auth-button.tsx', of('OAuthButton')),
  named('oauth-button.tsx', of('OAuthButton')),
  named('contactcard.tsx', card),
  named('chart-3d.tsx', of('Chart3D')),
  named('chart3d.tsx', of('Chart3D')),
  named('contact-list.tsx', `const Row = () => null\n${of('ContactList')}`),
  named('contact-list.jsx', `${of('Row')}\n${of('ContactList')}`),
  named('use-contact-card.tsx', card),
  named('factory.ts', card),
  named('wrong.test.tsx', card),
  named('wrong.spec.tsx', card),
  named('wrong.config.tsx', card),
  named('wrong.stories.tsx', card),
  named('types.d.ts', 'declare function ContactCard(): null'),
  named('types.tsx', 'export const MAX = 3'),
  named('other.tsx', `export default () => null\n${helper}`),
  named('unexported.tsx', 'function ContactCard() { return null }'),
  named('error-boundary.tsx', 'function Fallback() { return null }\nexport class ErrorBoundary {}'),
  named('boundary-with-helper.tsx', `export class ErrorBoundary {}\n${helper}`),
  named('card.tsx', 'const Inner = () => null\nexport default memo(Inner)'),
  named('input.tsx', 'function InputBase() { return null }\nexport default forwardRef(InputBase)'),
  named('button.tsx', 'const Base = () => null\nexport const Button = Object.assign(Base, { Icon })'),
  named('react-memo.tsx', `${helper}\nexport default React.memo(Card)`),
  named('named-react-memo.tsx', `${helper}\nexport const Card = React.memo(Inner)`),
  named('observer.tsx', `${helper}\nexport default observer(Card)`),
  named('wrapped-function.tsx', `${helper}\nexport const Card = observer(function () { return null })`),
  named('tagged.tsx', `${helper}\nexport const Card = styled.div\`\``),
  named('class-const.tsx', `${helper}\nexport const Card = class {}`),
  named('listed-class.tsx', `${helper}\nclass Card {}\nexport { Card }`),
  named('imported-default.tsx', `import Card from './card'\n${helper}\nexport default Card`),
  named('anonymous.tsx', `${helper}\nexport default class {}`),
  named('re-export.tsx', "export { ContactCard } from './contact-card'"),
  named('type-export.tsx', 'const ContactCard = () => null\nexport type { ContactCard }'),
  ...nextFiles.map((file) => named(`app/${file}.tsx`, route)),
  ...routeFiles.map((file) => named(`app/${file}.tsx`, route)),
  named('src/app/settings.jsx', route),
  named('pages/_app.tsx', route),
  named('src/pages/users/[id].tsx', route),
  named('app/listed.tsx', `${card}\nexport { ContactCard as default }`),
  named('app/wrapped.tsx', 'export default memo(Inner)\nexport function Row() { return null }'),
]

export const invalid = [
  misnamed('src/card.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('ContactCard.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('Contact-card.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('contact_card.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('card.js', 'ContactCard', 'contact-card.js', card),
  misnamed('card.native.tsx', 'ContactCard', 'contact-card.native.tsx', card),
  misnamed('card.web.tsx', 'ContactCard', 'contact-card.web.tsx', card),
  misnamed('contact-card.web-only.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('a.tsx', 'Chart3D', 'chart3d.tsx', of('Chart3D')),
  misnamed('b.tsx', 'Chart3DView', 'chart3d-view.tsx', of('Chart3DView')),
  misnamed('c.tsx', 'Step2Form', 'step2-form.tsx', of('Step2Form')),
  misnamed('d.tsx', 'H1Title', 'h1-title.tsx', of('H1Title')),
  misnamed('e.tsx', 'URLInput', 'url-input.tsx', of('URLInput')),
  misnamed('rows.tsx', 'Row', 'row.tsx', `${of('Row')}\n${of('Cell')}`),
  misnamed('list.tsx', 'ContactList', 'contact-list.tsx', `const Row = () => null\n${of('ContactList')}`),
  misnamed('default-function.tsx', 'ContactCard', 'contact-card.tsx', route),
  misnamed('default-name.tsx', 'ContactCard', 'contact-card.tsx', 'const ContactCard = () => null\nexport default ContactCard'),
  misnamed('default-cast.tsx', 'ContactCard', 'contact-card.tsx', 'const ContactCard = () => null\nexport default ContactCard satisfies FC'),
  misnamed('listed.tsx', 'ContactCard', 'contact-card.tsx', 'const ContactCard = () => null\nexport { ContactCard }'),
  misnamed('renamed.tsx', 'ContactCard', 'contact-card.tsx', 'const Base = () => null\nexport { Base as ContactCard }'),
  misnamed('listed-default.tsx', 'ContactCard', 'contact-card.tsx', 'const ContactCard = () => null\nexport { ContactCard as default }'),
  misnamed('constant.tsx', 'ContactCard', 'contact-card.tsx', `export const MAX = 3\n${card}`),
  misnamed('context.tsx', 'ContactCard', 'contact-card.tsx', `export const Theme = createContext(null)\n${card}`),
  misnamed('app/settings.tsx', 'ContactCard', 'contact-card.tsx', card),
  misnamed('apps/card.tsx', 'ContactCard', 'contact-card.tsx', route),
  misnamed('src/app.tsx', 'ContactCard', 'contact-card.tsx', route),
  misnamed('../app/outside.tsx', 'ContactCard', 'contact-card.tsx', route),
]
