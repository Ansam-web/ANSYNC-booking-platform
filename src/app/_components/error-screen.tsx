import Link from "next/link";

export default function ErrorScreen({ code, title, message, retry }: {
  code: string; title: string; message: string; retry?: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5 text-slate-900">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm sm:px-12">
        <Link href="/" className="text-xl font-black tracking-tight text-[#5145cd]">ANSYNC</Link>
        <p className="mt-8 text-6xl font-black tracking-tight text-[#5145cd]">{code}</p>
        <h1 className="mt-4 text-2xl font-bold">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{message}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {retry && <button type="button" onClick={retry} className="rounded-xl bg-[#5145cd] px-5 py-3 text-sm font-semibold text-white">Try again</button>}
          <Link href="/" className={`rounded-xl px-5 py-3 text-sm font-semibold ${retry ? "border border-slate-200 text-[#5145cd]" : "bg-[#5145cd] text-white"}`}>Back to home</Link>
        </div>
      </section>
    </main>
  );
}
