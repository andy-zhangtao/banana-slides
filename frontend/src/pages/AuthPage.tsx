import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Input, useToast } from '@/components/shared';
import { useAuthStore } from '@/store/useAuthStore';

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
    <div className="min-h-screen bg-background-primary flex items-center justify-center px-4">
      <Card className="w-full max-w-md p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground-primary">
            {mode === 'login' ? '登录' : '注册'}
          </h1>
          <p className="text-sm text-foreground-secondary mt-1">
            账号用于订单、额度与风格模板。本地可继续不登录使用开源能力。
          </p>
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          <div>
            <label className="block text-sm mb-1 text-foreground-secondary">邮箱</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          <div>
            <label className="block text-sm mb-1 text-foreground-secondary">密码</label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </div>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <Button type="submit" className="w-full" loading={loading}>
            {mode === 'login' ? '登录' : '注册并领取免费额度'}
          </Button>
        </form>

        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            className="text-banana-600 hover:underline"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          >
            {mode === 'login' ? '没有账号？注册' : '已有账号？登录'}
          </button>
          <Link to="/" className="text-foreground-secondary hover:underline">
            返回首页
          </Link>
        </div>
      </Card>
    </div>
  );
};

export default AuthPage;
