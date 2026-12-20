import { usePortalData, useActions } from "@/shared";
import { Link } from "@tanstack/react-router";
import { Clock3, Eye, Search, Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared";
import { PageHeader, SectionCard } from "@/shared";

export function EndUserKnowledgePage() {
  const { articles, kbCategories } = usePortalData();
  const actions = useActions();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const list = articles.filter(
    (a) =>
      (!cat || a.category === cat) &&
      (!q || `${a.title} ${a.summary} ${a.content}`.toLowerCase().includes(q)),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Hỗ trợ"
        title="Kho hướng dẫn"
        description="Tự xử lý nhanh các sự cố CNTT thường gặp."
      />

      <section className="relative overflow-hidden rounded-card border border-card bg-knowledge p-6 shadow-card sm:p-8">
        <div className="relative max-w-xl">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Sparkles className="size-3.5" /> {articles.length} bài hướng dẫn
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold">Bạn cần giúp gì hôm nay?</h2>
          <div className="mt-4 flex items-center gap-2">
            <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-card bg-card px-3 shadow-soft">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                aria-label="Tìm bài hướng dẫn"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="VD: mật khẩu, VPN, máy in..."
                className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </label>
            <select
              aria-label="Lọc theo chủ đề"
              className="field h-12 w-auto max-w-[50%] rounded-2xl bg-card pr-8 shadow-soft"
              value={cat ?? ""}
              onChange={(event) => setCat(event.target.value || null)}
            >
              <option value="">Mọi chủ đề</option>
              {kbCategories.map((category) => (
                <option key={category.name} value={category.name}>
                  {category.name} ({category.count})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <SectionCard title={cat ?? "Tất cả hướng dẫn"} description={`${list.length} bài viết`}>
        {list.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-muted-foreground">Chưa có hướng dẫn phù hợp.</p>
            <Button variant="brand" size="sm" className="mt-3" asChild>
              <Link to="/end-user/new-request">Gửi yêu cầu hỗ trợ</Link>
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {list.map((a) => (
              <li
                key={a.id}
                role="button"
                tabIndex={0}
                onClick={() => actions.openDocument(a.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") actions.openDocument(a.id);
                }}
                className="group rounded-xl border border-border/70 p-4 transition-all hover:border-primary/30 hover:bg-surface/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-primary">{a.category}</span>
                  {a.popular && (
                    <span className="rounded-md bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold text-warning">
                      Phổ biến
                    </span>
                  )}
                </div>
                <p className="mt-1 font-semibold group-hover:text-primary">{a.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{a.summary}</p>
                <div className="mt-3 flex items-center gap-4 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock3 className="size-3" /> {a.minutes} phút đọc
                  </span>
                  <span className="flex items-center gap-1">
                    <Eye className="size-3" /> {a.views}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
