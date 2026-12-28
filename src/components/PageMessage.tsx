export function PageMessage({ title, text }: { title: string; text?: string }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      {text && <p className="mt-2 text-slate-600">{text}</p>}
    </div>
  )
}
