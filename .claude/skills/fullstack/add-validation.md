# Skill: Add Validation

## Pattern
Zod-схема на межі (Server Action / route handler), одна схема на форму/entity, розташування `lib/validation/{domain}.schema.ts`.

```ts
export const leadSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email().optional(),
  messenger: z.string().max(120).optional(),
  projectDescription: z.string().trim().min(10).max(2000),
  consent: z.literal(true, { errorMap: () => ({ message: "consent_required" }) }),
}).refine((d) => d.email || d.messenger, {
  message: "email_or_messenger_required",
  path: ["email"],
});
```

## Форми і межі валідації
- Коротка форма (hero/CTA): ім'я, email або Telegram, короткий опис, consent.
- Розширена форма (`/start-project`): повний ~16-полів список — своя, ширша схема, не розширення короткої через `.extend()` без перегляду required-полів.
- `testimonials`/review-форма: рейтинг, текст відгуку, `allow_name`/`allow_company`/`allow_photo`/`allow_publication` — boolean-поля з explicit default `false`, ніколи `true` без дії користувача.

## Rules
- Валідація тільки на межі виклику (Server Action input) — не дублювати ту саму перевірку глибше в service/db-шарі.
- Помилка завжди одного шейпу: `{ success: false, error: string, fieldErrors?: Record<string, string[]> }` — компонент форми не парсить довільні error-формати.
- Client-side (React Hook Form + zodResolver) використовує **той самий** Zod-schema-об'єкт, що й Server Action — не дублювати правила вручну у двох місцях.
- Consent/GDPR-подібні поля — завжди required boolean, ніколи pre-checked.
