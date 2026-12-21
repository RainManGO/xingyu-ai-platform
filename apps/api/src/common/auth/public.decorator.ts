import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'xingyu:isPublic';

/** 标记无需登录会话的路由（登录、健康检查）。 */
export const Public = (): ClassDecorator & MethodDecorator => SetMetadata(IS_PUBLIC_KEY, true);
