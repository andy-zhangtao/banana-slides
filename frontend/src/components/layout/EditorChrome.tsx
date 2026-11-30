import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import logoUrl from '@/assets/logo.png';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export type EditorStep = 'outline' | 'detail' | 'preview' | 'template-setup';

const STEP_LABELS: Record<EditorStep, { zh: string; en: string }> = {
  outline: { zh: '大纲', en: 'Outline' },
  detail: { zh: '描述', en: 'Detail' },
  preview: { zh: '预览', en: 'Preview' },
  'template-setup': { zh: '模板', en: 'Templates' },
};

const STEP_ORDER: EditorStep[] = ['outline', 'detail', 'preview'];

type EditorChromeProps = {
  brandTitle: string;
  pageTitle: string;
  step?: EditorStep;
  localeZh?: boolean;
  onBack?: () => void;
  backLabel?: string;
  backDisabled?: boolean;
  homeHref?: string;
  center?: React.ReactNode;
  mobileCenter?: React.ReactNode;
  actions?: React.ReactNode;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  /** Preview locks to viewport height */
  lockViewport?: boolean;
  className?: string;
};

export function EditorChrome({
  brandTitle,
  pageTitle,
  step,
  localeZh = true,
  onBack,
  backLabel,
  backDisabled,
  homeHref = '/',
  center,
  mobileCenter,
  actions,
  toolbar,
  children,
  lockViewport = false,
  className,
}: EditorChromeProps) {
  return (
    <div
      className={cn(
        'banana-wash flex flex-col',
        lockViewport ? 'h-screen overflow-hidden' : 'min-h-screen',
        className,
      )}
    >
      <header className="sticky top-0 z-40 flex-shrink-0 border-b border-border/80 bg-background/80 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2 px-3 py-2 md:gap-4 md:px-6 md:py-2.5">
          <div className="flex min-w-0 flex-shrink-0 items-center gap-2 md:gap-3">
            {onBack && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onBack}
                disabled={backDisabled}
                className="flex-shrink-0"
              >
                <ArrowLeft />
                <span className="hidden sm:inline">{backLabel || (localeZh ? '返回' : 'Back')}</span>
              </Button>
            )}
            <Link to={homeHref} className="flex min-w-0 items-center gap-1.5 no-underline md:gap-2">
              <img
                src={logoUrl}
                alt=""
                className="h-7 w-7 flex-shrink-0 rounded-md object-contain md:h-8 md:w-8"
              />
              <span className="font-heading truncate text-base font-semibold tracking-tight text-foreground md:text-lg">
                {brandTitle}
              </span>
            </Link>
            <Separator orientation="vertical" className="mx-0.5 hidden h-5 lg:block" />
            <span className="hidden truncate text-sm font-medium text-muted-foreground lg:inline">
              {pageTitle}
            </span>
            {step && (
              <div className="ml-1 hidden items-center gap-1 md:flex">
                {STEP_ORDER.map((s, i) => {
                  const active = s === step || (step === 'template-setup' && s === 'detail');
                  const done =
                    STEP_ORDER.indexOf(step === 'template-setup' ? 'detail' : step) > i;
                  return (
                    <React.Fragment key={s}>
                      {i > 0 && (
                        <span className="text-[10px] text-muted-foreground/60">/</span>
                      )}
                      <Badge
                        variant={active ? 'default' : done ? 'secondary' : 'outline'}
                        size="sm"
                        className={cn(!active && !done && 'opacity-60')}
                      >
                        {localeZh ? STEP_LABELS[s].zh : STEP_LABELS[s].en}
                      </Badge>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>

          {center && (
            <div className="mx-auto hidden min-w-0 max-w-xl flex-1 md:block md:-translate-x-2 md:pr-8">
              {center}
            </div>
          )}

          {actions && (
            <div className="flex flex-shrink-0 items-center gap-1 md:gap-2">{actions}</div>
          )}
        </div>

        {mobileCenter && <div className="border-t border-border/50 px-3 py-2 md:hidden">{mobileCenter}</div>}
      </header>

      {toolbar && (
        <div className="flex-shrink-0 border-b border-border/80 bg-card/80 px-3 py-3 backdrop-blur-sm md:px-6 md:py-3.5">
          {toolbar}
        </div>
      )}

      {children}
    </div>
  );
}
