import * as React from 'react';
import {
  Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, NoAccess, Table,
  Input, Label, Checkbox, AlertDialog, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@xingyu/ui';
import type { ModelConfig, ModelConfigInput, ModelConfigTestResult, Page } from '@xingyu/api-types';
import { apiFetch, ApiError, ERROR_MESSAGES } from '../api/client';
import { useAuth } from '../auth';
import { ENDPOINTS, MODEL_CONFIG_PERMISSION } from './endpoints';

/** 展示掩码：后端只给 hasApiKey + apiKeyLast4，明文永不回显。 */
function displayKey(cfg: ModelConfig): string {
  return cfg.hasApiKey ? `••••••••${cfg.apiKeyLast4 ?? ''}` : '未设置';
}

/** 去尾部斜杠，避免 baseUrl 与 /chat/completions 拼接出双斜杠。 */
function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

type FormField = 'name' | 'baseUrl' | 'model' | 'apiKey' | 'timeoutMs';
type FieldErrors = Partial<Record<FormField, string>>;

const FIELD_ORDER: FormField[] = ['name', 'baseUrl', 'model', 'apiKey', 'timeoutMs'];
const FIELD_SET = new Set<string>(FIELD_ORDER);

/** 字段级校验：与服务端 strict 边界一致（前端能拦的先拦），apiKey 省略=无鉴权/不变。 */
function validateFields(input: ModelConfigInput): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.name.trim();
  if (!name || name.length > 100) errors.name = '名称须为 1–100 个字符';
  const baseUrl = input.baseUrl.trim();
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl) || baseUrl.length > 500) errors.baseUrl = 'Base URL 须以 http:// 或 https:// 开头且不超过 500 字符';
  const model = input.model.trim();
  if (!model || model.length > 200) errors.model = '模型标识须为 1–200 个字符';
  if (input.apiKey !== undefined && input.apiKey !== '') {
    const key = input.apiKey.trim();
    if (!key || key.length > 500) errors.apiKey = 'API Key 须为 1–500 个字符';
  }
  if (input.timeoutMs !== undefined && (!Number.isInteger(input.timeoutMs) || input.timeoutMs < 1000 || input.timeoutMs > 60000)) {
    errors.timeoutMs = '超时须为 1000–60000 毫秒之间的整数';
  }
  return errors;
}

function validateInput(input: ModelConfigInput, editing: boolean): string | null {
  void editing;
  const errors = validateFields(input);
  for (const field of FIELD_ORDER) {
    if (errors[field]) return errors[field] as string;
  }
  return null;
}

/** 服务端 422 errors[] 映射到已知表单字段；未知字段留给通用错误展示。 */
function serverFieldErrorsOf(err: unknown): FieldErrors {
  if (!(err instanceof ApiError)) return {};
  const errors: FieldErrors = {};
  for (const item of err.fieldErrors ?? []) {
    if (FIELD_SET.has(item.field)) errors[item.field as FormField] = item.message;
  }
  return errors;
}

/** 422 errors[] → 逐字段文案；其余按 RFC7807 code 映射。保留 detail 便于展示后端中文原因。 */
function formErrorOf(err: unknown): string {
  if (!(err instanceof ApiError)) return '保存失败，请稍后重试';
  if (err.fieldErrors?.length) return err.fieldErrors.map((e) => `${e.field}: ${e.message}`).join('；');
  if (err.code === 'conflict') return '名称已存在，请更换后重试';
  if (err.code === 'not_found') return '配置不存在或已被删除，请刷新后重试';
  if (err.code === 'forbidden') return ERROR_MESSAGES.forbidden;
  if (err.code === 'model_unavailable') return err.message; // 含「缺少 MODEL_CONFIG_SECRET」等中文 detail
  return ERROR_MESSAGES[err.code] ?? err.message;
}

export { displayKey, normalizeBaseUrl, validateInput, formErrorOf, validateFields, serverFieldErrorsOf };

const EMPTY_INPUT: ModelConfigInput = { name: '', baseUrl: '', model: '', timeoutMs: 30000, isDefault: false, enabled: true };

export function ModelConfigsPage() {
  const { permissions } = useAuth();
  const [configs, setConfigs] = React.useState<ModelConfig[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<ModelConfig | 'new' | null>(null);
  const [deleting, setDeleting] = React.useState<ModelConfig | null>(null);
  const deleteTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const formTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  const load = React.useCallback(async (nextCursor?: string) => {
    const qs = nextCursor ? `?cursor=${encodeURIComponent(nextCursor)}` : '';
    return apiFetch<Page<ModelConfig>>(`${ENDPOINTS.modelConfigs}${qs}`);
  }, []);

  const refresh = React.useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    load()
      .then((r) => { if (active) { setConfigs(r.items); setCursor(r.nextCursor); } })
      .catch((err: unknown) => { if (active) setError(err instanceof ApiError ? err.message : '模型配置加载失败'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load]);

  React.useEffect(() => {
    if (!permissions.includes(MODEL_CONFIG_PERMISSION)) return;
    return refresh();
  }, [permissions, refresh]);

  async function loadMore() {
    if (!cursor) return;
    try {
      const r = await load(cursor);
      setConfigs((prev) => [...prev, ...r.items]);
      setCursor(r.nextCursor);
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : '模型配置加载失败');
    }
  }

  async function remove() {
    if (!deleting) return;
    setError(null);
    try {
      // DELETE → 200 { ok: true }；不解析 body，成功即刷新。
      await apiFetch(ENDPOINTS.modelConfig(deleting.id), { method: 'DELETE' });
      setDeleting(null);
      refresh();
    } catch (err: unknown) {
      setError(err instanceof ApiError ? (ERROR_MESSAGES[err.code] ?? err.message) : '删除失败');
    }
  }

  async function patch(cfg: ModelConfig, patchBody: Partial<ModelConfigInput>) {
    setError(null);
    try {
      await apiFetch(ENDPOINTS.modelConfig(cfg.id), { method: 'PATCH', body: JSON.stringify(patchBody) });
      refresh();
    } catch (err: unknown) {
      setError(formErrorOf(err));
    }
  }

  if (!permissions.includes(MODEL_CONFIG_PERMISSION)) {
    return <NoAccess title="无权限查看" description={`当前账号缺少平台权限 ${MODEL_CONFIG_PERMISSION}。`} />;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>模型设置</CardTitle>
            <p className="text-sm text-muted-foreground">租户级模型接入配置；API Key 仅写不读，页面不展示明文。</p>
          </div>
          <Button
            size="sm"
            className="w-full sm:w-auto"
            onClick={(e) => { formTriggerRef.current = e.currentTarget; setEditing('new'); }}
          >
            添加模型
          </Button>
        </CardHeader>
      </Card>

      {error && <Alert tone="danger" title={error}>请稍后重试。</Alert>}

      <Card>
        <CardHeader><CardTitle>配置列表</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Table<ModelConfig>
            columns={[
              { key: 'name', header: '名称' },
              { key: 'baseUrl', header: 'Base URL' },
              { key: 'model', header: '模型' },
              { key: 'apiKey', header: 'API Key', render: (row) => displayKey(row) },
              { key: 'timeoutMs', header: '超时(ms)', render: (row) => row.timeoutMs },
              { key: 'flags', header: '状态', render: (row) => (
                <span className="flex flex-wrap gap-1">
                  {row.isDefault && <Badge tone="info">默认</Badge>}
                  <Badge tone={row.enabled ? 'success' : 'neutral'}>{row.enabled ? '启用' : '停用'}</Badge>
                </span>
              ) },
              { key: 'updatedAt', header: '更新时间' },
              { key: 'actions', header: '操作', render: (row) => (
                <span className="flex flex-wrap gap-1">
                  <Button variant="outline" size="sm" onClick={(e) => { formTriggerRef.current = e.currentTarget; setEditing(row); }}>编辑</Button>
                  <Button variant="outline" size="sm" disabled={row.isDefault} onClick={() => void patch(row, { isDefault: true })}>设为默认</Button>
                  <Button variant="outline" size="sm" onClick={() => void patch(row, { enabled: !row.enabled })}>{row.enabled ? '停用' : '启用'}</Button>
                  <Button variant="outline" size="sm" onClick={() => void patch(row, { isDefault: false })}>取消默认</Button>
                  <TestConnectionButton cfg={row} onError={setError} />
                  <Button variant="destructive" size="sm" onClick={(e) => { deleteTriggerRef.current = e.currentTarget; setDeleting(row); }}>删除</Button>
                </span>
              ) },
            ]}
            rows={configs}
            loading={loading}
            emptyText="暂无模型配置"
          />
          {cursor && !loading && <Button variant="outline" size="sm" onClick={() => void loadMore()}>加载更多</Button>}
        </CardContent>
      </Card>

      <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const el = deleteTriggerRef.current;
            if (el?.isConnected) el.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>删除模型配置「{deleting?.name}」</AlertDialogTitle>
            <AlertDialogDescription>
              此操作不可撤销。{deleting?.isDefault ? '删除后租户无默认模型，将回落环境配置或降级。' : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void remove()}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent
          className="max-h-[85vh] overflow-y-auto sm:max-w-lg"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const el = formTriggerRef.current;
            if (el?.isConnected) el.focus();
          }}
        >
          {editing && (
            <ConfigForm
              editing={editing}
              onClose={() => setEditing(null)}
              onSaved={() => { setEditing(null); refresh(); }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** 测试连接：成功仅 200 { ok:true, latencyMs, model }；失败一律 503 model_unavailable（RFC7807）。 */
function TestConnectionButton({ cfg, onError }: { cfg: ModelConfig; onError: (msg: string) => void }) {
  const [testing, setTesting] = React.useState(false);
  const [result, setResult] = React.useState<ModelConfigTestResult | null>(null);

  async function test() {
    if (testing) return;
    setTesting(true);
    setResult(null);
    try {
      const r = await apiFetch<ModelConfigTestResult>(ENDPOINTS.testModelConfig(cfg.id), { method: 'POST', body: '{}' });
      setResult(r);
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : '测试连接失败';
      // 503 detail 为中文原因；补一句排查提示但不回显上游原文 / key。
      onError(`${msg}（请检查 Base URL、模型标识是否正确，或更新 API Key 后重试）`);
    } finally {
      setTesting(false);
    }
  }

  return (
    <span>
      <Button variant="outline" size="sm" onClick={() => void test()} disabled={testing}>{testing ? '测试中…' : '测试连接'}</Button>
      {result && (
        <span className="ml-2 text-xs" aria-live="polite">
          连接成功（{result.latencyMs}ms · {result.model}）
        </span>
      )}
    </span>
  );
}

/** 新增/编辑弹窗表单；编辑时 apiKey 留空 = 不变（不发送该字段），成功关闭并刷新。 */
function ConfigForm({ editing, onClose, onSaved }: {
  editing: ModelConfig | 'new';
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = editing === 'new';
  const [input, setInput] = React.useState<ModelConfigInput>(() => isNew ? { ...EMPTY_INPUT } : {
    name: editing.name, baseUrl: editing.baseUrl, model: editing.model,
    timeoutMs: editing.timeoutMs, isDefault: editing.isDefault, enabled: editing.enabled,
  });
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  function set<K extends keyof ModelConfigInput>(key: K, value: ModelConfigInput[K]) {
    setInput((prev) => ({ ...prev, [key]: value }));
    setFormError(null);
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key as FormField];
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const nextErrors = validateFields(input);
    setFieldErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;
    setSaving(true);
    try {
      const body: ModelConfigInput = {
        name: input.name.trim(),
        baseUrl: normalizeBaseUrl(input.baseUrl),
        model: input.model.trim(),
        timeoutMs: input.timeoutMs ?? 30000,
        isDefault: input.isDefault ?? false,
        enabled: input.enabled ?? true,
      };
      const key = input.apiKey?.trim();
      if (key) body.apiKey = key; // 省略 = 无鉴权/不变；空串绝不发送（后端 422）
      if (isNew) {
        await apiFetch(ENDPOINTS.modelConfigs, { method: 'POST', body: JSON.stringify(body) });
      } else {
        await apiFetch(ENDPOINTS.modelConfig((editing as ModelConfig).id), { method: 'PATCH', body: JSON.stringify(body) });
      }
      setInput({ ...EMPTY_INPUT });
      onSaved();
    } catch (err: unknown) {
      const mapped = serverFieldErrorsOf(err);
      setFieldErrors(mapped);
      const unknown = err instanceof ApiError
        ? (err.fieldErrors ?? []).filter((item) => !FIELD_SET.has(item.field))
        : [];
      if (unknown.length > 0) {
        setFormError(unknown.map((item) => `${item.field}: ${item.message}`).join('；'));
      } else if (Object.keys(mapped).length === 0) {
        setFormError(formErrorOf(err));
      } else {
        setFormError(null);
      }
    } finally {
      setSaving(false);
    }
  }

  function fieldClass(error?: string): string | undefined {
    return error ? 'border-destructive focus-visible:ring-destructive' : undefined;
  }

  function fieldError(id: string, error?: string) {
    if (!error) return null;
    return <p id={id} className="text-xs text-destructive">{error}</p>;
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isNew ? '添加模型' : `编辑模型：${editing.name}`}</DialogTitle>
        <DialogDescription>
          {isNew ? '填写模型接入信息，带 * 为必填项。保存后立即生效。' : '修改模型配置；API Key 留空表示不修改。'}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4 sm:grid-cols-2">
        <Label htmlFor="model-config-name" className="space-y-1 text-sm">
          <span>名称 <span className="text-destructive" aria-hidden="true">*</span></span>
          <Input
            id="model-config-name"
            value={input.name}
            onChange={(e) => set('name', e.target.value)}
            aria-required="true"
            aria-invalid={fieldErrors.name ? 'true' : undefined}
            aria-describedby={fieldErrors.name ? 'model-config-name-error' : undefined}
            className={fieldClass(fieldErrors.name)}
          />
          {fieldError('model-config-name-error', fieldErrors.name)}
        </Label>
        <Label htmlFor="model-config-model" className="space-y-1 text-sm">
          <span>模型标识 <span className="text-destructive" aria-hidden="true">*</span></span>
          <Input
            id="model-config-model"
            value={input.model}
            onChange={(e) => set('model', e.target.value)}
            aria-required="true"
            aria-invalid={fieldErrors.model ? 'true' : undefined}
            aria-describedby={fieldErrors.model ? 'model-config-model-error' : undefined}
            className={fieldClass(fieldErrors.model)}
          />
          {fieldError('model-config-model-error', fieldErrors.model)}
        </Label>
        <Label htmlFor="model-config-base-url" className="space-y-1 text-sm sm:col-span-2">
          <span>Base URL <span className="text-destructive" aria-hidden="true">*</span></span>
          <Input
            id="model-config-base-url"
            value={input.baseUrl}
            onChange={(e) => set('baseUrl', e.target.value)}
            placeholder="https://api.example.com/v1"
            aria-required="true"
            aria-invalid={fieldErrors.baseUrl ? 'true' : undefined}
            aria-describedby={fieldErrors.baseUrl ? 'model-config-base-url-error' : undefined}
            className={fieldClass(fieldErrors.baseUrl)}
          />
          {fieldError('model-config-base-url-error', fieldErrors.baseUrl)}
        </Label>
        <Label htmlFor="model-config-api-key" className="space-y-1 text-sm sm:col-span-2">
          <span>API Key {isNew ? '（可选，留空 = 无鉴权内网端点）' : '（留空 = 不修改）'}</span>
          <Input
            id="model-config-api-key"
            type="password"
            autoComplete="off"
            value={input.apiKey ?? ''}
            onChange={(e) => set('apiKey', e.target.value)}
            aria-invalid={fieldErrors.apiKey ? 'true' : undefined}
            aria-describedby={fieldErrors.apiKey ? 'model-config-api-key-error' : undefined}
            className={fieldClass(fieldErrors.apiKey)}
          />
          {fieldError('model-config-api-key-error', fieldErrors.apiKey)}
        </Label>
        <Label htmlFor="model-config-timeout-ms" className="space-y-1 text-sm">
          <span>超时（ms，1000–60000）</span>
          <Input
            id="model-config-timeout-ms"
            type="number"
            min={1000}
            max={60000}
            value={input.timeoutMs ?? ''}
            onChange={(e) => set('timeoutMs', e.target.value === '' ? undefined : Number(e.target.value))}
            aria-invalid={fieldErrors.timeoutMs ? 'true' : undefined}
            aria-describedby={fieldErrors.timeoutMs ? 'model-config-timeout-ms-error' : undefined}
            className={fieldClass(fieldErrors.timeoutMs)}
          />
          {fieldError('model-config-timeout-ms-error', fieldErrors.timeoutMs)}
        </Label>
        <div className="flex items-end gap-4 text-sm">
          <Label className="flex items-center gap-2"><Checkbox checked={!!input.enabled} onCheckedChange={(v) => set('enabled', v === true)} />启用（停用后不参与模型解析）</Label>
          <Label className="flex items-center gap-2"><Checkbox checked={!!input.isDefault} onCheckedChange={(v) => set('isDefault', v === true)} />设为默认</Label>
        </div>
        {formError && <div className="sm:col-span-2"><Alert tone="danger">{formError}</Alert></div>}
        <DialogFooter className="sm:col-span-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>取消</Button>
          <Button type="submit" disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
        </DialogFooter>
      </form>
    </>
  );
}
