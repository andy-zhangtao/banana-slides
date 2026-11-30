import { Link, useNavigate } from 'react-router-dom';
import { Globe, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { useTheme } from '@/hooks/useTheme';
import { useTranslation } from 'react-i18next';
import logoUrl from '@/assets/logo.png';
import { BRAND, brandName, brandShort } from '@/config/brand';
import { cn } from '@/lib/utils';

type AppHeaderProps = {
  className?: string;
};

export function AppHeader({ className }: AppHeaderProps) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const { theme, setTheme, isDark } = useTheme();
  const zh = i18n.language?.startsWith('zh');

  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b border-border/80 bg-background/80 backdrop-blur-xl',
        className,
      )}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:h-16 md:px-6">
        <Link to="/" className="flex items-center gap-2.5 no-underline">
          <img
            src={logoUrl}
            alt={brandName(zh)}
            className="h-9 w-auto rounded-md object-contain md:h-10"
          />
          <div className="flex flex-col leading-none">
            <span className="font-heading text-lg font-semibold tracking-tight text-foreground md:text-xl">
              {brandShort(zh)}
            </span>
            <span className="hidden text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:block">
              {BRAND.en.name}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-0.5 sm:gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            title={zh ? '语言' : 'Language'}
            onClick={() => i18n.changeLanguage(zh ? 'en' : 'zh')}
          >
            <Globe />
          </Button>

          <Menu>
            <MenuTrigger
              className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
            >
              {theme === 'system' ? (
                <Monitor className="size-4" />
              ) : isDark ? (
                <Moon className="size-4" />
              ) : (
                <Sun className="size-4" />
              )}
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => setTheme('light')}>
                <Sun /> {zh ? '浅色' : 'Light'}
              </MenuItem>
              <MenuItem onClick={() => setTheme('dark')}>
                <Moon /> {zh ? '深色' : 'Dark'}
              </MenuItem>
              <MenuItem onClick={() => setTheme('system')}>
                <Monitor /> {zh ? '系统' : 'System'}
              </MenuItem>
              <MenuSeparator />
              <MenuItem onClick={() => navigate('/settings')}>
                <Settings /> {zh ? '设置' : 'Settings'}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
    </header>
  );
}
