import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '@/components/shared';
import {
  createBillingOrder,
  getEpayStatus,
  listBillingOrders,
  listBillingPlans,
  submitEpayCheckout,
  type BillingOrder,
  type BillingPlan,
} from '@/api/authBilling';
import { useAuthStore } from '@/store/useAuthStore';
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

export const BillingPage: React.FC = () => {
  const { user, entitlement, refreshMe, hydrate } = useAuthStore();
  const { show } = useToast();
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [orders, setOrders] = useState<BillingOrder[]>([]);
  const [epayReady, setEpayReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const [p, o, e] = await Promise.all([
          listBillingPlans(),
          listBillingOrders(),
          getEpayStatus(),
        ]);
        setPlans(p.data?.plans || []);
        setOrders(o.data?.orders || []);
        setEpayReady(Boolean(e.data?.configured));
      } catch (err: any) {
        show({
          message: err?.response?.data?.error?.message || '加载账单失败',
          type: 'error',
        });
      }
    })();
  }, [user, show]);

  const buy = async (plan: BillingPlan, provider: 'mock' | 'alipay') => {
    setBusy(true);
    try {
      const res = await createBillingOrder({ plan_id: plan.id, provider });
      if (!res.success || !res.data) throw new Error(res.message || '下单失败');
      if (provider === 'alipay' && res.data.payment) {
        show({ message: '正在跳转支付宝…', type: 'info' });
        submitEpayCheckout(res.data.payment);
        return;
      }
      show({ message: '支付成功，额度已到账', type: 'success' });
      await refreshMe();
      const o = await listBillingOrders();
      setOrders(o.data?.orders || []);
    } catch (err: any) {
      show({
        message: err?.response?.data?.error?.message || err?.message || '支付失败',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="banana-wash min-h-screen">
        <AppHeader />
        <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
          <Card className="w-full">
            <CardHeader>
              <CardTitle>订单与套餐</CardTitle>
              <CardDescription>请先登录后再查看订单或购买套餐。</CardDescription>
            </CardHeader>
            <CardFooter className="justify-center">
              <Link to="/auth">
                <Button>去登录</Button>
              </Link>
            </CardFooter>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="banana-wash min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
              Account
            </p>
            <h1 className="font-heading mt-1 text-3xl font-semibold tracking-tight">
              账户与订单
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
          </div>
          <Link
            to="/"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            返回首页
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>剩余生图额度</CardDescription>
              <CardTitle className="text-3xl tabular-nums">
                {entitlement?.quota_images_remaining ?? 0}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>剩余提壳额度</CardDescription>
              <CardTitle className="text-3xl tabular-nums">
                {entitlement?.quota_shells_remaining ?? 0}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-semibold">套餐</h2>
            <Badge variant={epayReady ? 'success' : 'warning'}>
              {epayReady ? '支付宝已配置' : '仅模拟支付'}
            </Badge>
          </div>
          {!epayReady && (
            <Alert variant="warning">
              <AlertTitle>易支付未配置</AlertTitle>
              <AlertDescription>
                支付宝通道不可用，本地可用「模拟支付」验收额度到账。
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {plans
              .filter((p) => p.code !== 'free')
              .map((plan) => (
                <Card key={plan.id}>
                  <CardHeader>
                    <CardTitle>{plan.name}</CardTitle>
                    <CardDescription>
                      生图 {plan.quota_images} · 提壳 {plan.quota_shells}
                    </CardDescription>
                  </CardHeader>
                  <CardPanel>
                    <div className="font-heading text-3xl font-semibold tabular-nums">
                      ¥{(plan.price_cents / 100).toFixed(2)}
                    </div>
                  </CardPanel>
                  <CardFooter className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busy}
                      onClick={() => buy(plan, 'mock')}
                    >
                      模拟支付
                    </Button>
                    <Button
                      size="sm"
                      loading={busy}
                      disabled={!epayReady}
                      onClick={() => buy(plan, 'alipay')}
                    >
                      支付宝
                    </Button>
                  </CardFooter>
                </Card>
              ))}
          </div>
        </section>

        <Separator />

        <section className="space-y-4">
          <h2 className="font-heading text-lg font-semibold">订单</h2>
          {orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无订单</p>
          ) : (
            <div className="space-y-2">
              {orders.map((order) => (
                <Card key={order.id} className="flex-row items-center justify-between gap-4 p-4">
                  <div>
                    <div className="font-medium">
                      {order.plan?.name || order.plan_id}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {order.created_at?.slice(0, 19).replace('T', ' ')} · {order.provider}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular-nums">
                      ¥{(order.amount_cents / 100).toFixed(2)}
                    </div>
                    <Badge variant="outline" className="mt-1">
                      {order.status}
                    </Badge>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default BillingPage;
