# REST API

在 DeepSeek Harness 中保存多个 REST 接口及其凭据，由模型按指定条目调用。每个条目有一份独立的本地任务备注。

## 安装

在 DSH 的 **插件 → 添加插件** 中输入版本对应的 Release 安装包地址。

```text
https://github.com/GaTTGeng/dsh-rest-api/releases/download/v1.0.5/dsh-rest-api-1.0.5.tgz
```

如果 Release 附件下载超时，可在同一安装入口使用该 Release 的 GitHub 标签源码包。

```text
https://codeload.github.com/GaTTGeng/dsh-rest-api/tar.gz/refs/tags/v1.0.5
```

## 填写地址和凭据

点击左侧导航的 **REST API** 打开管理页，也可以从 **插件 → REST API** 进入。点击 **新增条目**，填写名称、完整基础地址和 Key / Token。基础地址示例：`https://api.example.com/v1`。

- **Bearer Token**：自动添加 `Authorization: Bearer <Key/Token>`。
- **Basic（用户名 + Token）**：自动将 `用户名:密码/Token` 进行 Base64 编码，添加 `Authorization: Basic <base64>`，适合 Jenkins 等 HTTP Basic 接口。
- **自定义请求头**：例如 `X-API-Key: <Key/Token>`，适合不能使用 Bearer 的接口。
- **无需鉴权**：不注入凭据；可单独用于调用公开接口。

Key / Token 使用 DSH 的独立凭据库，与连接元数据分开。页面和模型工具只显示凭据状态。修改名称或同源路径时，凭据留空可保留当前值。更换服务来源或在页面切换到另一种鉴权方式时，请重新填写凭据。切换到无需鉴权或删除条目时会清除凭据，删除后的备注文件仍可在本地查看。

## 聊天框斜杠命令

在聊天框输入 `/rest-`，按菜单里的条目名称选择。每个条目都有一个与其 ID 相同的命令，改名后命令名称保持稳定，删除条目后命令也会移除。

- `/rest-条目ID` 把所选条目带入当前会话，接着输入任务即可。
- `/rest-条目ID 查询 /items 接口` 会把条目和任务一起提交给模型。

命令告诉模型使用哪个条目。如果条目有备注，模型可以按需读取，凭据仍由 `rest_request` 调用时自动注入。

## 给模型的三个工具

| 工具 | 用途 |
| --- | --- |
| `rest_manage` | `list`、`get`、`create`、`update`、`delete` 管理条目。列表和详情只给 `hasNote`、`noteLength`，不返回备注正文。工具允许设置或轮换凭据；正常使用时应由用户在管理页填写密钥，避免在对话中传递。 |
| `rest_request` | 指定条目及 HTTP 方法、路径、请求头、请求体、超时时间。插件按条目注入凭据，返回状态码、响应头和正文。4xx/5xx 响应正常返回；网络或配置失败报错。 |
| `rest_note` | `read` 按需读取、`append` 追加、`replace` 全量替换。正文只在 `read` 返回；插件提示模型在相关任务中需要历史时读取，任务完成后写总结，不按调用次数记录。工具说明要求保留已有记录、总结结果和后续注意事项，不把密钥写入备注。 |

`rest_request` 的路径相对条目的基础地址。例如基础地址为 `https://api.example.com/v1`，`path: "/users?limit=10"` 访问 `https://api.example.com/v1/users?limit=10`；以 `/` 开头的路径也拼接到基础地址路径之后。也可以传同源完整 URL，此时不会再次拼接基础地址的路径。

请求头可附加自定义字段。条目保留鉴权头的设置权，且更换 API 来源时需重新填写凭据。请求使用所选条目的同一来源，收到 3xx 时直接返回状态和 `Location`。`GET` 和 `HEAD` 使用无正文请求。非 JSON 文本使用字符串 `body` 并设置 `Content-Type`。单次响应最多读取并返回 1 MiB 正文，`responseBytes` 是保留的字节数，`truncated` 标记截断。响应正文按 UTF-8 处理。

## 数据位置和边界

数据位于 DSH 主目录下的 `rest-api` 子目录，默认是 `%USERPROFILE%\.dsh\rest-api`：

- `connections.json`：名称、基础地址、鉴权类型、用户名（仅 Basic）和请求头名。不保存 Key / Token。
- `notes/<条目ID>.md`：备注文件，可直接查看，UTF-8，每条最多 32,000 字符。页面编辑使用读取时的长度检查并发修改；模型替换备注也支持 `expectedLength`。
- Key / Token 由 DSH 的凭据服务保存，记录键为 `dsh-rest-api/<条目ID>`，不混入备注或连接 JSON。

备注是可读的明文文件，用户和模型可以读写。模型用 `rest_note read` 获取对应条目的正文，写入操作返回条目 ID 和备注长度。任务收尾提示由插件提供，实际总结由模型编写。备注应只含非敏感信息。普通 HTTP 地址会明文传输，生产环境优先使用 HTTPS。

管理页支持新建、编辑、删除条目、填写或更换凭据，以及复制、编辑和保存备注。插件本身不提供公网 REST 代理，也不向界面展示凭据值。

## 本地验证

测试仅依赖 Node.js 22+ 和本机回环 HTTP 服务，使用临时目录和测试凭据，不访问真实 API。在包目录运行：

```powershell
node smoke.mjs
```

离线测试覆盖模型工具、请求头与请求体、鉴权注入、同源和重定向、超时、凭据掩码、备注按需读取和文件持久化，以及管理页的后端接口。
