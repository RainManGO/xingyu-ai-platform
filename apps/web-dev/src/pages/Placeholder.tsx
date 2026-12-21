import { Alert, Card } from '@xingyu/ui';

/** 占位页：骨架阶段不做真实数据交互，只标明模块与后续接入点。 */
export function PagePlaceholder({ title, description, todo }: { title: string; description?: string; todo?: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      <Card className="p-6">
        <p className="text-sm text-muted-foreground">{description ?? '该页面为骨架占位，待接口与交互稿就绪后实现。'}</p>
        {todo && (
          <div className="mt-4">
            <Alert tone="info" title="待接入">{todo}</Alert>
          </div>
        )}
      </Card>
    </div>
  );
}
