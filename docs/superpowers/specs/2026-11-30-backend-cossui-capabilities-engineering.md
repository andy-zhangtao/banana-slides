# 后端怎么改（大白话版）

> 对应产品说明：`docs/superpowers/specs/2026-11-30-prd-cossui-frontend-rebuild.md`  
> 对应开工清单：`docs/superpowers/plans/2026-11-30-cossui-frontend-rebuild-handoff.md`  
> 分支：`feat/cossui-frontend-rebuild`  
> 规矩：**能改后端，但别另起炉灶**——渲染、去字、生图都接着现有代码改。

---

## 先说清楚改多大

| 你要的功能 | 后端麻烦程度 | 怎么干 |
|---|---|---|
| 一句话生成 PPT | 几乎不用改 | 现在就能跑；后面加「选用某套壳」和扣次数就行 |
| 上传文档生成 PPT | 几乎不用改 | 参考文件解析继续用；前端换入口 |
| 上传 PPT 去字当模板（借壳） | **大活，先干这个** | 把现有「转图 + 去字 + 当模板生图」串成一条新产品流 |
| 注册登录支付订单 | **另一摊大活** | 现在根本没有用户表；单独做，别跟借壳绑死 |

三条线别缠一起：

1. **借壳模板** —— 先做，能单独上  
2. **账号支付** —— 另做；做好了再给生图、提壳接口加登录和扣费  
3. **前端换皮** —— 一句话/文档先接真接口；借壳和支付接口没好就先 mock

---

## 家里已经有啥（别再写一遍）

### 1. 把 PPT 变成一页页图片

现在有两处差不多的代码：

- PPT 翻新里：LibreOffice 转 PDF，再用 PyMuPDF 出图（写在 `project_controller` 里，又长又难复用）
- 模板 PDF 拆页：`pdf_image_service.pdf_to_page_images`（已经封装好了）

**要做的事：** 抽一个公共小模块（暂叫 `deck_render_service`）：

- PPTX → PDF  
- PDF → 每页 PNG  

翻新接口对外行为不变，里面改成调这个公共模块。借壳流程也调它。别复制粘贴第三份。

### 2. 生图怎么认模板

现在生图只认**当前这个项目**里的模板图（`ProjectTemplateAsset`），通过 `resolve_page_template` 找。

所以：用户确认好的「壳」不能永远只躺在全局目录里让生图去猜。  
**新建项目时，要把壳图拷进这个项目的模板库。** 拷完之后，和现在手动上传模板走同一条路。

### 3. 去字能力

导出「简单可编辑」时已经有一条路：`text_only=True`

- 百度 OCR 找字  
- 模型把字抹掉，留下背景  
- 得到一张干净底图 `clean_background.png`

借壳就用这条，**只要干净底图**。  
不要走完整可编辑导出（别抠图标、别上 MinerU 全套、别重建 PPTX）。

环境得配好百度 OCR（或以后换成别的 OCR）。没配就返回清楚错误，让用户去设置里补。

### 4. 这些不是借壳，别拿来凑数

| 现成功能 | 为啥不算借壳 |
|---|---|
| PPT 翻新 | 读旧文章再生成新内容，是「换文」，不是「留壳」 |
| 模板库上传 PDF 拆页 | 只拆图，**字还在图上** |
| 用户风格模板（UserStyleTemplate） | 就一段文字描述，没有图 |
| 用户模板图（UserTemplate） | 单张图，没有「多页一套 + 去字」 |
| `/api/extract-style` | 看图写风格文案，不是去字底板 |

### 5. 账号这块现在是空的

- 没有用户、订单、支付表  
- Settings 里的 OpenAI OAuth 是连模型用的，不是给终端用户登录的  
- 官网那套账号别未经同意往这个分支搬

---

## 大活一：借壳模板怎么做

### 人话流程

```
用户上传公司 PPT
  → 转成一页页图（带字）
  → 每页去字，留下背景和 Logo
  → 用户预览：这页留、那页扔、失败的重试
  → 点确认，存成「一套壳」
  → 以后一句话/文档新建项目时勾选这套壳
  → 系统把干净图拷进新项目当模板
  → 正常生图（和现在用模板图一样）
```

一句话：**壳可以跨项目反复用；真正生图时，还是进当前项目的模板库。**

### 新两张表

**style_shell_sets（一套壳）**

- 谁的、叫啥、原文件在哪  
- 状态：排队中 / 处理中 / 可预览 / 已确认 / 失败  
- 页数、画幅比例  

**style_shell_pages（壳里的一页）**

- 带字原图路径  
- 去字后的图路径  
- 去字状态：成功 / 失败 / 彻底放弃  
- 试了几次（试满了就作废，别反复用烂结果）  
- 用户要不要留这一页  

文件大概放这：

```text
uploads/style-shells/<套壳id>/
  original.pptx 或 .pdf
  pages/page_001_original.png   # 带字
  pages/page_001_clean.png      # 去字
  pages/page_001_thumb.png
```

### 新两种后台任务

| 任务 | 干啥 |
|---|---|
| `EXTRACT_STYLE_SHELL` | 总控：转 PDF → 出图 → 给每页丢去字任务 → 汇总成「可预览」或「失败」 |
| `DETEXT_STYLE_SHELL_PAGE` | 单页去字；失败就加次数，次数用尽标记为放弃 |

现在的 Task 表基本都要挂在某个 project 上。两种搞法：

- **推荐：建一个临时「工场项目」**（`creation_type=style_shell_workspace`），任务挂在它上面。少改表。  
- 或者把 Task 的 project_id 改成可空，再加壳 id —— 改动更大。

默认走推荐那种。

### 接口（给前端用）

```http
POST   /api/style-shells/from-ppt          # 上传 PPT/PDF，开始提壳
GET    /api/style-shells                   # 我的壳列表
GET    /api/style-shells/:id               # 一套壳详情（含每页原图/去字图）
POST   /api/style-shells/:id/pages/:pid/retry-detext   # 单页重试去字
PATCH  /api/style-shells/:id/pages/:pid    # 这页留还是扔
POST   /api/style-shells/:id/confirm       # 确认入库（至少留一页成功去字的）
DELETE /api/style-shells/:id               # 删掉这套壳
```

新建项目时多两个可选参数：

```http
POST /api/projects
  ...原有字段...
  style_shell_set_id   # 用哪套已确认的壳
  style_shell_mode     # single=全项目一张；multi=多页模板（默认）
```

服务器收到后：

1. 确认这套壳已经 `confirmed`  
2. 把用户留下的、去字成功的页，拷进项目模板库（`source=style_shell`）  
3. 按 single/multi 写好模板模式  
4. 画幅比例可以跟着壳走  

**不要改** `resolve_page_template` 的查找顺序。壳拷进去之后，和普通模板没区别。

### 去字怎么接

新建一个薄封装（如 `style_shell_detext.py`）：

- 里面调现成的 `ImageEditabilityServiceFactory(text_only=True)`  
- 只要干净背景图  
- 别从导出控制器倒着 import 一堆东西  

翻新那条业务逻辑别动（除了共用渲染函数）。

### 借壳这块别干的事

- 别去读旧 PPT 文案填大纲（那是翻新）  
- 别把「PDF 拆页但没去字」当成做完了  
- 别指望生图时在 prompt 里写一句「请去掉文字」代替预先去字（不稳，也不能预览确认）  
- 别把官网模板市场搬进开源主线  

### 借壳要测啥

- 渲染公共模块：有/没有 LibreOffice 时的表现  
- 去字：成功落盘、失败重试、次数用尽作废  
- 确认：一页都没有 → 报错；有页 → 状态变已确认  
- 新建项目带壳 id：模板数量对、source 对、生图能读到**去字图**不是带字原图  
- 翻新接口回归：还是翻新，没被借壳改坏  
- 两个入口别混：`/renovation` vs `/style-shells/from-ppt`

---

## 大活二：注册登录支付

### 要补啥

现在没有，得新建：

- 用户（先定一种：邮箱密码 或 OAuth）  
- 登录态（token 或 session）  
- 套餐和剩余次数  
- 订单（下单 → 已付 / 失败 / 退款）  
- 支付渠道做成可插拔（别一上来写死一家）  
- 中间件：生图、导出、提壳这些耗次数的接口要拦  

### 建议的小表

- `users`  
- `orders`  
- `entitlements`（还剩多少次生图、提壳等）  
- `projects.owner_user_id`（可空，兼容现在没主人的老数据）

### 接口大概长这样

```http
POST /api/auth/register
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me

GET  /api/billing/plans
POST /api/billing/orders
GET  /api/billing/orders
GET  /api/billing/orders/:id
POST /api/billing/webhooks/:provider   # 支付平台回调
```

### 和创作怎么挂钩（越少越好）

- 开关 `AUTH_REQUIRED`：关着 = 和现在开源版一样，随便用  
- 开着：没登录 401；次数不够给明确错误码  
- **真提交生图任务成功再扣次数**；失败把次数加回去。别前端点一下按钮就扣。  

### 账号这块别干的事

- 别把官网 Landing / 内测 / 访客隔离默认塞进来  
- 支付渠道没定之前，别把某家 SDK 焊死在核心路径  
- 别用前端 localStorage 假登录对外说「支持支付了」

---

## 一句话 / 文档生成：后端几乎不动

- 一句话：老链路继续；创建项目时可选带上 `style_shell_set_id`  
- 文档：参考文件上传解析继续用；前端自己区分入口就行，不必为了 UI 改数据库枚举  
- 以后账号开关打开了，这两条也走同一套扣次中间件  

---

## 大概会动哪些文件

**新建**

- `deck_render_service.py` —— PPT/PDF 出图公共入口  
- `style_shell_detext.py` —— 去字薄封装  
- `style_shell_service.py` —— 壳的业务逻辑、拷进项目  
- `style_shell_controller.py` —— HTTP 接口  
- `style_shell_set.py` / `style_shell_page.py` —— 表模型  
- 一条 alembic migration  
- 对应单测  
- （账号）user / order / auth / billing 相关文件  

**改一点**

- `project_controller.py` —— 翻新改调公共渲染；创建项目接收壳 id  
- `task_manager.py` —— 注册提壳、去字任务  
- `file_service.py` —— 壳文件目录读写删除  
- 模板 asset 的 source 允许 `style_shell`  
- `app.py` —— 挂新路由；可选挂登录中间件  

**尽量别动**

- `resolve_page_template` 的优先级  
- 翻新任务的业务含义  
- 完整可编辑导出整条大链路（借壳只用去字那一小段）  

---

## 先做啥后做啥

```text
第一步  抽出公共渲染，翻新回归还是绿的
        壳的表 + 提壳/去字任务 + 接口 + 确认
        新建项目能带壳 id 并拷进模板库

第二步  拷进去后自动分析标签；单页重试打磨；预留扣次钩子

第三步  真登录 + 真支付；开关打开后项目必须有主人
```

注意：

- 借壳第一步**不依赖**账号（主人字段先空着也行）  
- 没接真支付前，对外别吹「能付费」  
- 没配 OCR 时，接口要说人话，别甩一堆堆栈  

---

## 容易踩的坑

| 坑 | 怎么躲 |
|---|---|
| 去字把 Logo 当字擦了 | 沿用现有校验；让用户预览；不好就扔页/重试 |
| 机器没装 LibreOffice | 和翻新同一套报错；文档里写可先转成 PDF 再传 |
| Task 必须挂项目 | 用临时工场项目 |
| 用户分不清翻新和借壳 | 两个入口、两套文案；禁止在翻新上打补丁假装借壳 |
| 支付把借壳拖死 | 分 PR、分线做 |
| 官网代码误合进来 | 对照 `AGENTS.md` 看分支隔离 |

### 动手前还得拍板的几件事

1. Task 挂临时工场项目，还是改 Task 表允许没有项目？  
2. 第一版默认「多页都当模板」，还是允许「只留一张当统一模板」？  
3. 登录先做邮箱密码，还是只做第三方登录？  
4. 这阶段要不要真收款？收哪家的？  
5. 开源默认版 `AUTH_REQUIRED` 建议关着。  

---

## 怎样算后端做完了

- [ ] 上传 PPT/PDF → 跑完 → 每页能看到带字图和去字图  
- [ ] 确认后，新建项目带上壳 id → 项目里出现 `source=style_shell` 的模板  
- [ ] 生图读到的是去字图，不是带字原图  
- [ ] 翻新接口还是翻新，没坏  
- [ ] 去字失败能重试；试满作废；确认时不能拿作废页充数  
- [ ] 鉴权关掉时老测试还过；打开时没 token 返回 401  

---

## 和产品文档的关系

- 产品怎么讲、怎么验收：看 PRD  
- 后端具体怎么改、改哪些文件：看本文  
- 前端只调接口，自己不去写去字、不自己扣费  
