# i18n: Next.js (App Router, `src/`) + next-intl
Locales: `en` (default), `id`, `zh` (Simplified). Stored in `locale` cookie, no URL routing.

`npm install next-intl`

## `messages/{en,id,zh}.json` (same keys)
```json
{"Game":{"start":"Start Game","score":"Score: {score}"}}
```
- id: `Mulai Permainan`, `Skor: {score}`
- zh: `开始游戏`, `得分：{score}`

## `src/i18n/request.ts`
```ts
import {cookies} from 'next/headers';
import {getRequestConfig} from 'next-intl/server';

export default getRequestConfig(async () => {
  const saved = (await cookies()).get('locale')?.value;
  const locale = saved && ['en','id','zh'].includes(saved) ? saved : 'en';
  return {locale, messages: (await import(`../../messages/${locale}.json`)).default};
});
```

## `next.config.ts`
```ts
import createNextIntlPlugin from 'next-intl/plugin';
export default createNextIntlPlugin()({});
```
Keep any existing config inside `({...})`.

## `src/app/layout.tsx`
- `import {NextIntlClientProvider} from 'next-intl'`
- `import {getLocale} from 'next-intl/server'`
- Make layout `async`, set `<html lang={await getLocale()}>`
- Wrap `{children}` in `<NextIntlClientProvider>`

## Client component
```tsx
'use client';
const t = useTranslations('Game');   // from 'next-intl'
const locale = useLocale();          // from 'next-intl'
const router = useRouter();          // from 'next/navigation'
const setLocale = (l: string) => {
  document.cookie = `locale=${l}; path=/; max-age=31536000`;
  router.refresh();
};
// t('start'), t('score', {score: 100})
// <select value={locale} onChange={e => setLocale(e.target.value)}> with en, id, zh options
```

## Gotchas
- Doesn't work with `output: 'export'`.
- Redraw `<canvas>` text on locale change.
- Avoid fixed-width buttons (Indonesian runs long).
- Add a Chinese fallback font.
