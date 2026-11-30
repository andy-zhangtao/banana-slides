import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useToast } from '@/components/shared';
import {
  confirmStyleShell,
  createStyleShellFromPpt,
  deleteStyleShell,
  getStyleShell,
  listStyleShells,
  patchStyleShellPage,
  retryStyleShellDetext,
  styleShellImageUrl,
  type StyleShellSet,
} from '@/api/styleShell';
import { AppHeader } from '@/components/layout/AppHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export const StyleShellPage: React.FC = () => {
  const { show } = useToast();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [sets, setSets] = useState<StyleShellSet[]>([]);
  const [active, setActive] = useState<StyleShellSet | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  const refreshList = useCallback(async () => {
    const res = await listStyleShells();
    setSets(res.data?.sets || []);
  }, []);

  useEffect(() => {
    refreshList().catch(() => {
      /* empty list ok when unauthenticated open */
    });
  }, [refreshList]);

  const pollUntilPreview = async (setId: string) => {
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const detail = await getStyleShell(setId);
      const shell = detail.data;
      if (!shell) continue;
      setActive(shell);
      if (
        shell.status === 'preview_ready' ||
        shell.status === 'failed' ||
        shell.status === 'confirmed'
      ) {
        return shell;
      }
    }
    throw new Error('提取超时，请稍后在列表中查看');
  };

  const onUpload = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!/\.(pdf|pptx|ppt)$/.test(lower)) {
      show({ message: '仅支持 PDF / PPTX', type: 'error' });
      return;
    }
    setUploading(true);
    try {
      const res = await createStyleShellFromPpt(file, file.name.replace(/\.[^.]+$/, ''));
      if (!res.success || !res.data) throw new Error(res.message || '上传失败');
      show({ message: '已开始去字提壳，请稍候…', type: 'success' });
      const shell = await pollUntilPreview(res.data.set_id);
      await refreshList();
      if (shell.status === 'failed') {
        show({ message: shell.error_message || '提壳失败', type: 'error' });
      }
    } catch (err: any) {
      show({
        message: err?.response?.data?.error?.message || err?.message || '提壳失败',
        type: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const openSet = async (id: string) => {
    setBusy(true);
    try {
      const res = await getStyleShell(id);
      setActive(res.data || null);
    } catch (err: any) {
      show({
        message: err?.response?.data?.error?.message || '加载失败',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleKeep = async (pageId: string, keep: boolean) => {
    if (!active) return;
    const res = await patchStyleShellPage(active.id, pageId, keep);
    if (res.data?.page) {
      setActive({
        ...active,
        pages: (active.pages || []).map((p) => (p.id === pageId ? res.data!.page : p)),
      });
    }
  };

  const retryPage = async (pageId: string) => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await retryStyleShellDetext(active.id, pageId);
      const refreshed = await getStyleShell(active.id);
      setActive(refreshed.data || null);
      if (res.data?.page?.detext_status !== 'completed') {
        show({ message: res.data?.page?.detext_error || '重试未成功', type: 'error' });
      }
    } catch (err: any) {
      show({
        message: err?.response?.data?.error?.message || '重试失败',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await confirmStyleShell(active.id);
      setActive(res.data?.set || active);
      await refreshList();
      show({ message: '已确认风格模板，可在一句话生成时选用', type: 'success' });
      navigate(`/?style_shell_set_id=${active.id}`);
    } catch (err: any) {
      show({
        message: err?.response?.data?.error?.message || '确认失败',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async (id: string) => {
    if (!confirm('确定删除这套风格模板？')) return;
    await deleteStyleShell(id);
    if (active?.id === id) setActive(null);
    await refreshList();
  };

  return (
    <div className="banana-wash min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            <ArrowLeft className="size-4" /> 返回首页
          </Link>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            Style Shell · F4
          </p>
          <h1 className="font-heading mt-1 text-3xl font-semibold tracking-tight">
            PPT 风格模板
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            借壳不借文：上传公司/个人 PPT，去掉文字后留下背景与 Logo，当作新内容的视觉模板。
            这和「PPT 内容翻新」不是一回事。
          </p>
        </div>

        <Alert variant="info">
          <AlertTitle>产品边界</AlertTitle>
          <AlertDescription>
            本页只提取去字底板。若要保留旧文案并重生内容，请回首页使用「PPT 内容翻新」。
          </AlertDescription>
        </Alert>

        <Card>
          <CardPanel className="pt-6">
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.ppt,.pptx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className={cn(
                'flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 px-6 py-12 text-center transition hover:bg-muted/70',
                uploading && 'opacity-64',
              )}
            >
              <Upload className="mb-3 size-8 text-foreground" />
              <div className="font-medium">
                {uploading ? '正在提取…' : '点击或拖拽上传 PDF / PPTX'}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                系统会去字并生成可预览的干净底板
              </div>
            </button>
          </CardPanel>
        </Card>

        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">我的模板套</CardTitle>
              <CardDescription>{sets.length} 套</CardDescription>
            </CardHeader>
            <CardPanel className="space-y-1">
              {sets.length === 0 && (
                <p className="text-xs text-muted-foreground">还没有模板</p>
              )}
              {sets.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openSet(s.id)}
                  className={cn(
                    'w-full rounded-lg px-3 py-2 text-left text-sm transition hover:bg-accent',
                    active?.id === s.id && 'bg-accent',
                  )}
                >
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="outline" size="sm">
                      {s.status}
                    </Badge>
                    {s.page_count} 页
                  </div>
                </button>
              ))}
            </CardPanel>
          </Card>

          <div className="space-y-4">
            {!active && (
              <Card>
                <CardPanel className="py-12 text-center text-sm text-muted-foreground">
                  上传或选择左侧一套模板查看去字预览
                </CardPanel>
              </Card>
            )}
            {active && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-heading text-xl font-semibold">{active.name}</div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      状态 {active.status}
                      {active.error_message ? ` · ${active.error_message}` : ''}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {active.status !== 'confirmed' && (
                      <Button loading={busy} onClick={onConfirm}>
                        <Check />
                        确认入库
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => onDelete(active.id)}>
                      <Trash2 />
                      删除
                    </Button>
                  </div>
                </div>

                <Separator />

                <div className="grid gap-4 sm:grid-cols-2">
                  {(active.pages || []).map((page) => (
                    <Card key={page.id} className="overflow-hidden">
                      <div className="grid grid-cols-2 gap-px bg-border">
                        <div className="bg-card p-2">
                          <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                            原图
                          </div>
                          {page.original_url ? (
                            <img
                              src={styleShellImageUrl(page.original_url)}
                              alt={`original-${page.page_index}`}
                              className="w-full rounded-md"
                            />
                          ) : (
                            <div className="aspect-video rounded-md bg-muted" />
                          )}
                        </div>
                        <div className="bg-card p-2">
                          <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                            去字
                          </div>
                          {page.cleaned_url ? (
                            <img
                              src={styleShellImageUrl(page.cleaned_url)}
                              alt={`clean-${page.page_index}`}
                              className="w-full rounded-md"
                            />
                          ) : (
                            <div className="flex aspect-video items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">
                              {page.detext_status}
                            </div>
                          )}
                        </div>
                      </div>
                      <CardFooter className="justify-between gap-2 text-sm">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={page.user_keep}
                            disabled={active.status === 'confirmed'}
                            onChange={(e) => toggleKeep(page.id, e.target.checked)}
                          />
                          第 {page.page_index} 页保留
                        </label>
                        {page.detext_status !== 'completed' &&
                          page.detext_status !== 'rejected' &&
                          active.status !== 'confirmed' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={busy}
                              onClick={() => retryPage(page.id)}
                            >
                              <RefreshCw />
                              重试
                            </Button>
                          )}
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

export default StyleShellPage;
