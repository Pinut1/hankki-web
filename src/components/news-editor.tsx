"use client";
import { unstable_rethrow } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, useReducer, type ReactNode } from "react";
import type { ActionState } from "@/app/admin/actions";
import { editorReducer, initEditor, isDirty, type EditorFields } from "@/lib/editor-state";
import type { NewsPost, NewsStatus } from "@/lib/types";
import { NewsArticle } from "./news-article";

type Save = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function NewsEditor({ post, save }: { post: NewsPost | null; save: Save }) {
  const [editor, dispatch] = useReducer(editorReducer, post, initEditor);
  const { fields, tab } = editor;
  const dirty = isDirty(editor);

  const [result, submit, pending] = useActionState(async (prev: ActionState, req: { fields: EditorFields; version: number; status: NewsStatus }) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(req.fields)) form.set(k, v);
    form.set("version", String(req.version));
    form.set("status", req.status);
    try {
      const next = (await save(prev, form)) ?? {};
      if (next.ok && next.version) dispatch({ type: "saved", version: next.version, sent: req.fields });
      if (next.errors) dispatch({ type: "failed", fields: Object.keys(next.errors) });
      return next;
    } catch (e) {
      unstable_rethrow(e); // redirect는 실패가 아니다
      return { message: "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. 쓰던 내용은 이 화면에 남아 있습니다." };
    }
  }, {});

  // 다른 창에서 고친 뒤 이 화면으로 돌아왔을 때, 쓰던 내용이 없으면 새 내용으로 맞춘다.
  // 쓰던 내용이 있으면 그대로 두고, 저장할 때 version이 달라 막힌다.
  if (post && post.version > editor.version && !dirty && !pending) dispatch({ type: "synced", post });

  // 이동해도 이전 화면이 숨은 채 남을 수 있어서(Next.js Activity) id가 겹치지 않게 한다
  const uid = useId();

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const send = (status: NewsStatus) => startTransition(() => submit({ fields, version: editor.version, status }));
  const input = (field: keyof EditorFields) => ({
    id: `${uid}${field}`,
    name: field,
    value: fields[field],
    onChange: (e: { target: { value: string } }) => dispatch({ type: "edit", field, value: e.target.value }),
    "aria-invalid": Boolean(result.errors?.[field]),
    "aria-describedby": result.errors?.[field] ? `${uid}${field}-error` : undefined,
    className: "field",
  });
  const error = (field: keyof EditorFields) => result.errors?.[field];
  const published = post?.status === "published";
  const hasError = (l: "ko" | "en") => Boolean(result.errors?.[`title_${l}`] || result.errors?.[`body_${l}`]);

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <div>
        <div role="group" aria-label="쓰는 언어" className="mb-6 flex gap-2">
          {(["ko", "en"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={tab === l} onClick={() => dispatch({ type: "tab", tab: l })}
              className={`btn ${tab === l ? "btn-brand" : ""}`}>
              {l === "ko" ? "한국어" : "영어"}{hasError(l) ? " (확인 필요)" : ""}
            </button>
          ))}
        </div>
        <div className="space-y-5" key={tab}>
          <Field id={`${uid}title_${tab}`} label={tab === "ko" ? "제목" : "영어 제목 (비워도 됩니다)"} error={error(`title_${tab}`)}>
            <input {...input(`title_${tab}`)} lang={tab} />
          </Field>
          <Field id={`${uid}body_${tab}`} label={tab === "ko" ? "내용" : "영어 내용"} error={error(`body_${tab}`)}>
            <textarea {...input(`body_${tab}`)} lang={tab} rows={10} />
          </Field>
        </div>
        <div className="mt-5">
          <Field id={`${uid}slug`} label="주소 (영어 소문자, 숫자, 하이픈)" error={error("slug")}>
            <input {...input("slug")} placeholder="new-year-hours" maxLength={60} autoCapitalize="none" spellCheck={false} />
          </Field>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-brand" disabled={pending} onClick={() => send("published")}>{published ? "고친 내용 공개" : "공개하기"}</button>
          <button type="button" className="btn" disabled={pending} onClick={() => send("draft")}>{published ? "내리고 저장" : "작성 중으로 저장"}</button>
          <span className="text-sm text-soft">{pending ? "저장하는 중" : dirty ? "저장하지 않은 내용이 있습니다" : ""}</span>
        </div>
        <p role="status" className={`mt-4 ${result.ok ? "" : "text-danger"}`}>{result.ok && dirty ? "" : result.message}</p>
      </div>
      <section aria-label="미리보기" className="rounded bg-wash p-6">
        <p className="mb-6 text-sm text-soft">손님에게 이렇게 보입니다</p>
        <NewsArticle lang={tab} heading="h2" post={{
          title_ko: fields.title_ko || "제목", body_ko: fields.body_ko || "내용",
          title_en: fields.title_en || null, body_en: fields.body_en || null, published_at: post?.published_at ?? null,
        }} />
      </section>
    </div>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}
