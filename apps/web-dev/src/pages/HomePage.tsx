import { Card, CardContent, CardHeader, CardTitle, EmptyState } from '@xingyu/ui';
import { PagePlaceholder } from './Placeholder';

/** 工作台首页：最近开发会话空态 + 快捷入口占位。 */
export function HomePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">工作台</h1>
        <p className="mt-1 text-sm text-muted-foreground">AI 开发会话、方案线框预览、代码审查与部署。</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>最近会话</CardTitle></CardHeader>
          <CardContent>
            <EmptyState title="暂无开发会话" description="从需求描述开始一个新的 AI 开发会话。" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>快捷入口</CardTitle></CardHeader>
          <CardContent>
            <PagePlaceholder title="规约 / 方案 / 线框" description="会话详情采用单页分阶段展示当前产物与可执行动作。" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
