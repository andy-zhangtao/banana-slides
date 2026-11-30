import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '@/components/shared';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import logoUrl from '@/assets/logo.png';

export const AuthPage: React.FC = () => {
  const [params] = useSearchParams();
  const initialMode = params.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, register, loading, error } = useAuthStore();
  const { show } = useToast();
  const navigate = useNavigate();

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (mode === 'login') await login(email.trim(), password);
      else await register(email.trim(), password);
      show({ message: mode === 'login' ? '登录成功' : '注册成功', type: 'success' });
      navigate('/');
    } catch {
      show({ message: error || '操作失败', type: 'error' });
    }
  };

  return (
    <div className="banana-wash relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-banana-500/10 to-transparent" />
      <Card className="relative w-full max-w-md">
        <CardHeader className="items-center text-center">
          <img src={logoUrl} alt="梦幻 PPT" className="mb-2 h-12 w-auto rounded-lg object-contain" />
          <CardTitle className="font-heading text-2xl">
            {mode === 'login' ? '登录梦幻 PPT' : '注册梦幻 PPT'}
          </CardTitle>
          <CardDescription>
            账号用于订单、额度与风格模板。本地开源能力可不登录继续使用。
          </CardDescription>
        </CardHeader>
        <CardPanel>
          <form className="flex flex-col gap-4" onSubmit={onSubmit}>
            <Field>
              <FieldLabel>邮箱</FieldLabel>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
              />
            </Field>
            <Field>
              <FieldLabel>密码</FieldLabel>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="至少 6 位"
              />
              <FieldDescription>
                {mode === 'register' ? '注册成功后会领取免费额度（若后端已启用）。' : '使用注册时的邮箱密码登录。'}
              </FieldDescription>
            </Field>
            {error && <FieldError>{error}</FieldError>}
            <Button type="submit" className="w-full" size="lg" loading={loading}>
              {mode === 'login' ? '登录' : '注册并领取免费额度'}
            </Button>
          </form>
        </CardPanel>
        <CardFooter className="flex flex-col gap-3">
          <Separator />
          <div className="flex w-full items-center justify-between text-sm">
            <button
              type="button"
              className="text-foreground underline-offset-4 hover:underline"
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? '没有账号？注册' : '已有账号？登录'}
            </button>
            <Link to="/" className="text-muted-foreground underline-offset-4 hover:underline">
              返回首页
            </Link>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
};

export default AuthPage;
