export { cn } from './cn';
export {
  isDevPermission,
  isBusinessPermission,
  hasDevPermission,
  hasBusinessPermission,
  isValidNext,
  resolveLanding,
} from './permissions';

// ===== 兼容层（保留现有导出名与 props） =====
export {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Alert,
  AlertTitle,
  AlertDescription,
  Skeleton,
  Table,
  EmptyState,
  NoAccess,
  buttonVariants,
} from './components';
export type { ButtonProps, AlertTone, TableColumn, BadgeProps, BadgeTone } from './components';

// ===== shadcn/ui 原语（Radix + cva + cn + Tailwind 变量） =====
export { Button as ShadcnButton, buttonVariants as shadcnButtonVariants } from './components/ui/button';
export { Input } from './components/ui/input';
export type { InputProps } from './components/ui/input';
export { Textarea } from './components/ui/textarea';
export type { TextareaProps } from './components/ui/textarea';
export { Label } from './components/ui/label';
export {
  Card as ShadcnCard,
  CardHeader as ShadcnCardHeader,
  CardTitle as ShadcnCardTitle,
  CardDescription,
  CardContent as ShadcnCardContent,
  CardFooter,
} from './components/ui/card';
export { Badge as ShadcnBadge, badgeVariants } from './components/ui/badge';
export { Alert as ShadcnAlert, AlertTitle as ShadcnAlertTitle, AlertDescription as ShadcnAlertDescription, alertVariants } from './components/ui/alert';
export {
  Table as ShadcnTable,
  TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption,
} from './components/ui/table';
export { Skeleton as ShadcnSkeleton } from './components/ui/skeleton';
export { Separator } from './components/ui/separator';
export { Checkbox } from './components/ui/checkbox';
export { Switch } from './components/ui/switch';
export {
  Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectLabel,
  SelectItem, SelectSeparator, SelectScrollUpButton, SelectScrollDownButton,
} from './components/ui/select';
export {
  Dialog, DialogTrigger, DialogPortal, DialogClose, DialogOverlay, DialogContent, DialogContentInline,
  DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from './components/ui/dialog';
export {
  AlertDialog, AlertDialogTrigger, AlertDialogPortal, AlertDialogOverlay, AlertDialogContent,
  AlertDialogHeader, AlertDialogFooter, AlertDialogTitle, AlertDialogDescription,
  AlertDialogAction, AlertDialogCancel,
} from './components/ui/alert-dialog';

export { useIsMobile } from './components/ui/use-mobile';
export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './components/ui/tooltip';
export { Collapsible, CollapsibleTrigger, CollapsibleContent } from './components/ui/collapsible';
export {
  Sheet, SheetPortal, SheetOverlay, SheetTrigger, SheetClose, SheetContent,
  SheetHeader, SheetFooter, SheetTitle, SheetDescription,
} from './components/ui/sheet';
export {
  Breadcrumb, BreadcrumbList, BreadcrumbItem, BreadcrumbLink, BreadcrumbPage,
  BreadcrumbSeparator, BreadcrumbEllipsis,
} from './components/ui/breadcrumb';
export {
  SidebarProvider, Sidebar, SidebarTrigger, SidebarInset, SidebarHeader, SidebarFooter,
  SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarGroupAction, SidebarGroupContent,
  SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarMenuAction, SidebarMenuBadge,
  SidebarMenuSkeleton, SidebarMenuSub, SidebarMenuSubItem, SidebarMenuSubButton,
  SidebarSeparator, SidebarInput, useSidebar,
  SIDEBAR_COOKIE_NAME, SIDEBAR_COOKIE_MAX_AGE, SIDEBAR_WIDTH, SIDEBAR_WIDTH_MOBILE,
  SIDEBAR_WIDTH_ICON, SIDEBAR_KEYBOARD_SHORTCUT,
} from './components/ui/sidebar';
export type { SidebarMenuButtonProps } from './components/ui/sidebar';

export {
  PageRenderer,
  render,
  shouldRenderAction,
  validateWireframe,
  formatCell,
  findActionDialog,
  ACTION_BUTTON_VARIANT,
  STATE_TONE,
} from './PageRenderer';
export type {
  WireframePage,
  Block,
  FieldRef,
  Column,
  ColumnFormat,
  ActionRef,
  ActionVariant,
  StatusState,
  PageType,
  Tone,
  FieldDef,
  RenderContext,
  ActionSpec,
  TransitionSpec,
} from './PageRenderer';
