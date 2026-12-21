-- W3 门户动作确认：确认单需保存 params（execute 从服务端存值读取，不接受客户端改参）与服务端摘要。
ALTER TABLE public.action_confirmations
  ADD COLUMN IF NOT EXISTS params jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT '';
