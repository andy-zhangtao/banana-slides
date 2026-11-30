import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, useToast } from '@/components/shared';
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
      <div className="min-h-screen bg-background-primary flex items-center justify-center px-4">
        <Card className="p-8 max-w-md space-y-4 text-center">
          <h1 className="text-xl font-bold">订单与套餐</h1>
          <p className="text-foreground-secondary text-sm">请先登录后再查看订单或购买套餐。</p>
          <Link to="/auth">
            <Button>去登录</Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-primary px-4 py-10">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground-primary">账户与订单</h1>
            <p className="text-sm text-foreground-secondary mt-1">{user.email}</p>
          </div>
          <Link to="/" className="text-sm text-foreground-secondary hover:underline">
            返回首页
          </Link>
        </div>

        <Card className="p-6 grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm text-foreground-secondary">剩余生图额度</div>
            <div className="text-2xl font-semibold">
              {entitlement?.quota_images_remaining ?? 0}
            </div>
          </div>
          <div>
            <div className="text-sm text-foreground-secondary">剩余提壳额度</div>
            <div className="text-2xl font-semibold">
              {entitlement?.quota_shells_remaining ?? 0}
            </div>
          </div>
        </Card>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">套餐</h2>
          {!epayReady && (
            <p className="text-sm text-amber-600 dark:text-amber-400">
              易支付尚未配置：支付宝通道不可用，本地可用「模拟支付」验收额度。
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {plans
              .filter((p) => p.code !== 'free')
              .map((plan) => (
                <Card key={plan.id} className="p-5 space-y-3">
                  <div className="font-semibold text-lg">{plan.name}</div>
                  <div className="text-2xl">
                    ¥{(plan.price_cents / 100).toFixed(2)}
                  </div>
                  <div className="text-sm text-foreground-secondary">
                    生图 {plan.quota_images} · 提壳 {plan.quota_shells}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      loading={busy}
                      onClick={() => buy(plan, 'mock')}
                      variant="secondary"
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
                  </div>
                </Card>
              ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">订单</h2>
          {orders.length === 0 ? (
            <p className="text-sm text-foreground-secondary">暂无订单</p>
          ) : (
            <div className="space-y-2">
              {orders.map((order) => (
                <Card key={order.id} className="p-4 flex justify-between gap-4 text-sm">
                  <div>
                    <div className="font-medium">{order.plan?.name || order.plan_id}</div>
                    <div className="text-foreground-secondary">
                      {order.created_at?.slice(0, 19).replace('T', ' ')} · {order.provider}
                    </div>
                  </div>
                  <div className="text-right">
                    <div>¥{(order.amount_cents / 100).toFixed(2)}</div>
                    <div className="text-foreground-secondary">{order.status}</div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default BillingPage;
