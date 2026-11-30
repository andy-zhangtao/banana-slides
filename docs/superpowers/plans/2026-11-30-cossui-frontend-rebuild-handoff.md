# Handoff：`feat/cossui-frontend-rebuild`

> 配套 PRD：`docs/superpowers/specs/2026-11-30-prd-cossui-frontend-rebuild.md`  
> 配套后端工程规格：`docs/superpowers/specs/2026-11-30-backend-cossui-capabilities-engineering.md`  
> 分支用途：COSSUI 前端重构 + 四能力落地；**后端按工程规格改造**。本文只写开工顺序；API 以工程规格为准。

---

## 分支

```text
base:   origin/main
branch: feat/cossui-frontend-rebuild
```

本地若曾 stash 过 nano-banana 热补丁，与本分支无关，勿误应用到此分支提交。

---

## 需求落点（文件）

| 文件 | 作用 |
|---|---|
| `docs/superpowers/specs/2026-11-30-prd-cossui-frontend-rebuild.md` | 产品定义、四功能、验收、分期 |
| `docs/superpowers/specs/2026-11-30-backend-cossui-capabilities-engineering.md` | 后端改动范围、复用锚点、模型/API/任务、文件清单 |
| 本文 | 开工顺序与代码锚点速查 |

---

## 现有代码锚点（复用，不要重造轮子）

### F2 一句话

- UI：`frontend/src/pages/Home.tsx`（`CreationType = 'idea'`）  
- API：`createProject` → `generate/outline` → descriptions → images  

### F3 文档

- UI：Home 参考文件上传区  
- API：`uploadReferenceFile` / `triggerFileParse` / `associateFileToProject`  

### 旧「翻新」（≠ F4）

- UI：`CreationType = 'ppt_renovation'`  
- API：`createPptRenovationProject`  
- **新 UI 必须与 F4 分入口**  

### F4（工程规格 Track A）

- 复用：翻新渲染、`pdf_image_service`、`text_only` 去字、`ProjectTemplateAsset` + `resolve_page_template`  
- 新增：`StyleShellSet` / `StyleShellPage`、`EXTRACT_STYLE_SHELL`、`/api/style-shells/*`、创建项目 `style_shell_set_id`  
- 详情与文件清单：工程规格 §2 / §5  

### F1（工程规格 Track B）

- OSS 无用户 / 订单；本仓新建账号域 + `AUTH_REQUIRED` 开关  
- 勿从 `production/bananaslides-online` 未经确认搬官网专属逻辑  

---

## 后端落地状态（2026-11-30）

已在本分支落地（待前端对接）：

- `deck_render_service` + 翻新改用公共渲染  
- Style Shell：模型 / migration / `/api/style-shells/*` / EXTRACT 任务 / confirm / 创建项目 `style_shell_set_id`  
- Auth/Billing：`/api/auth/*`、`/api/billing/*`、`AUTH_REQUIRED` 开关、mock 支付发额度  
- 易支付支付宝：`services/payments/epay.py`；下单 `provider=alipay` 返回 submit 表单参数；异步通知 `GET/POST /api/billing/webhooks/epay` 验签入账（需配置 `EPAY_*`）  
- 单测：`test_deck_render_service`、`test_style_shell_api`、`test_auth_billing_api`、`test_epay_payment`

## 建议开工顺序（前端）

1. **COSSUI 壳**：四入口信息架构（PRD §4）；F4 对接 `/api/style-shells`  
2. **接 F2 / F3**：换皮跑通；创建时带 `style_shell_set_id`  
3. **账号页**：对接 `/api/auth` + `/api/billing`；`AUTH_REQUIRED` 部署再打开  
4. 工程规格 §7 未拍板项（支付真渠道、F4 默认 single/multi）按产品决定  

---

## API 权威来源

以工程规格为准：

- F4：§2.4 `/api/style-shells`  
- F1：§3.3 `/api/auth/*`、`/api/billing/*`  
- 创建项目扩展字段：`style_shell_set_id`、`style_shell_mode`  

---

## 明确不做（本 handoff）

- 把 F4 做成翻新换皮或未去字 PDF 拆页  
- 仅用前端假支付冒充 F1 已上线  
- 未拍板同步官网 `production/bananaslides-online`  
- 平行重造渲染 / 去字 / 生图管线  

---

## 验收速查

- F2 / F3：真实创建 → 生图 → 导出  
- F4：去字预览 → confirm → 新项目 assets 为 cleaned 图 → 生图读壳；与 `/renovation` 回归分离  
- F1：`AUTH_REQUIRED=false` 不破坏 OSS；为 true 时无 token 401；未接真支付不得对外宣传 
