import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, RefreshCw, Check, Trash2, ArrowLeft } from 'lucide-react';
import { Button, Card, useToast } from '@/components/shared';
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
      if (shell.status === 'preview_ready' || shell.status === 'failed' || shell.status === 'confirmed') {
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
    <div className="min-h-screen bg-background-primary px-4 py-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Link to="/" className="inline-flex items-center gap-1 text-sm text-foreground-secondary hover:underline mb-2">
              <ArrowLeft className="w-4 h-4" /> 返回首页
            </Link>
            <h1 className="text-2xl font-bold text-foreground-primary">PPT 风格模板</h1>
            <p className="text-sm text-foreground-secondary mt-1">
              借壳不借文：上传公司/个人 PPT，去掉文字后留下背景与 Logo，当作新内容的视觉模板。
              这和「PPT 翻新」不是一回事。
            </p>
          </div>
        </div>

        <Card className="p-6">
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
            className="w-full border-2 border-dashed border-banana-400/60 rounded-xl p-10 text-center hover:bg-banana-50/40 dark:hover:bg-background-hover transition"
          >
            <Upload className="w-8 h-8 mx-auto mb-3 text-banana-600" />
            <div className="font-medium">{uploading ? '正在提取…' : '点击或拖拽上传 PDF / PPTX'}</div>
            <div className="text-sm text-foreground-secondary mt-1">系统会去字并生成可预览的干净底板</div>
          </button>
        </Card>

        <div className="grid lg:grid-cols-[240px_1fr] gap-6">
          <Card className="p-4 space-y-2 h-fit">
            <div className="text-sm font-semibold mb-2">我的模板套</div>
            {sets.length === 0 && (
              <p className="text-xs text-foreground-secondary">还没有模板</p>
            )}
            {sets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => openSet(s.id)}
                className={`w-full text-left rounded-lg px-3 py-2 text-sm ${
                  active?.id === s.id ? 'bg-banana-100 dark:bg-background-hover' : 'hover:bg-background-hover'
                }`}
              >
                <div className="font-medium truncate">{s.name}</div>
                <div className="text-xs text-foreground-secondary">
                  {s.status} · {s.page_count} 页
                </div>
              </button>
            ))}
          </Card>

          <div className="space-y-4">
            {!active && (
              <Card className="p-8 text-sm text-foreground-secondary text-center">
                上传或选择左侧一套模板查看去字预览
              </Card>
            )}
            {active && (
              <>
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div>
                    <div className="font-semibold text-lg">{active.name}</div>
                    <div className="text-sm text-foreground-secondary">
                      状态 {active.status}
                      {active.error_message ? ` · ${active.error_message}` : ''}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {active.status !== 'confirmed' && (
                      <Button loading={busy} onClick={onConfirm} icon={<Check className="w-4 h-4" />}>
                        确认入库
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      onClick={() => onDelete(active.id)}
                      icon={<Trash2 className="w-4 h-4" />}
                    >
                      删除
                    </Button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  {(active.pages || []).map((page) => (
                    <Card key={page.id} className="overflow-hidden">
                      <div className="grid grid-cols-2 gap-px bg-background-secondary">
                        <div className="bg-background-primary p-2">
                          <div className="text-[10px] text-foreground-tertiary mb-1">原图</div>
                          {page.original_url ? (
                            <img
                              src={styleShellImageUrl(page.original_url)}
                              alt={`original-${page.page_index}`}
                              className="w-full rounded"
                            />
                          ) : (
                            <div className="aspect-video bg-background-secondary" />
                          )}
                        </div>
                        <div className="bg-background-primary p-2">
                          <div className="text-[10px] text-foreground-tertiary mb-1">去字</div>
                          {page.cleaned_url ? (
                            <img
                              src={styleShellImageUrl(page.cleaned_url)}
                              alt={`clean-${page.page_index}`}
                              className="w-full rounded"
                            />
                          ) : (
                            <div className="aspect-video bg-background-secondary flex items-center justify-center text-xs text-foreground-secondary">
                              {page.detext_status}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-3 flex items-center justify-between gap-2 text-sm">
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
                              icon={<RefreshCw className="w-3 h-3" />}
                            >
                              重试
                            </Button>
                          )}
                      </div>
                    </Card>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StyleShellPage;
