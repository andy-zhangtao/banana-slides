import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CreditCard,
  FolderOpen,
  Globe,
  HelpCircle,
  ImagePlus,
  Layers,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { useAuthStore } from '@/store/useAuthStore';
import { useTheme } from '@/hooks/useTheme';
import { useTranslation } from 'react-i18next';
import logoUrl from '@/assets/logo.png';
import { BRAND, brandName, brandShort } from '@/config/brand';
import { GithubRepoCard } from '@/components/shared';
import { cn } from '@/lib/utils';

type AppHeaderProps = {
  onMaterialGenerate?: () => void;
  onMaterialCenter?: () => void;
  onHelp?: () => void;
  className?: string;
};

export function AppHeader({
  onMaterialGenerate,
  onMaterialCenter,
  onHelp,
  className,
}: AppHeaderProps) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const { user, logout } = useAuthStore();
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
          {onMaterialGenerate && (
            <Button
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={onMaterialGenerate}
            >
              <ImagePlus />
              <span className="hidden md:inline">{zh ? '素材' : 'Assets'}</span>
            </Button>
          )}
          {onMaterialCenter && (
            <Button
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={onMaterialCenter}
            >
              <FolderOpen />
              <span className="hidden lg:inline">{zh ? '素材库' : 'Library'}</span>
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => navigate('/history')}>
            <span className="text-xs sm:text-sm">{zh ? '历史' : 'History'}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex"
            onClick={() => navigate('/style-shells')}
          >
            <Layers />
            <span className="hidden md:inline">{zh ? '风格壳' : 'Shells'}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex"
            onClick={() => navigate('/billing')}
          >
            <CreditCard />
            <span className="hidden lg:inline">{zh ? '订单' : 'Billing'}</span>
          </Button>

          {user ? (
            <Menu>
              <MenuTrigger
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'max-w-[10rem]',
                )}
              >
                <UserRound className="size-4" />
                <span className="hidden truncate sm:inline">{user.email}</span>
              </MenuTrigger>
              <MenuPopup align="end" className="min-w-44">
                <MenuItem onClick={() => navigate('/billing')}>
                  <CreditCard />
                  {zh ? '账户与订单' : 'Billing'}
                </MenuItem>
                <MenuItem onClick={() => navigate('/settings')}>
                  <Settings />
                  {zh ? '设置' : 'Settings'}
                </MenuItem>
                <MenuItem onClick={() => logout()}>
                  <LogOut />
                  {zh ? '退出' : 'Log out'}
                </MenuItem>
              </MenuPopup>
            </Menu>
          ) : (
            <Button size="sm" onClick={() => navigate('/auth')}>
              <UserRound />
              {zh ? '登录' : 'Sign in'}
            </Button>
          )}

          <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />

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
            </MenuPopup>
          </Menu>

          {onHelp && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onHelp}
              title={zh ? '帮助' : 'Help'}
            >
              <HelpCircle />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden md:inline-flex"
            onClick={() => navigate('/settings')}
          >
            <Settings />
          </Button>

          <div className="hidden xl:block">
            <GithubRepoCard />
          </div>

          {!user && (
            <Badge variant="outline" className="ml-1 hidden lg:inline-flex">
              OSS
            </Badge>
          )}
        </div>
      </div>
    </header>
  );
}
