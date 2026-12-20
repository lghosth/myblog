import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import type { JSX } from "solid-js";
import { sample } from "es-toolkit/array";

import { currentLocale, getT } from "@/i18n";
import { formatContentDate } from "@/toolkit/posts/contentDate";
import { SidebarCalendar } from "./SidebarCalendar";
import { normalizeRightSidebarCardOrder } from "@/toolkit/ui/rightSidebar";
import type { SidebarPost, SidebarMoment } from "@/toolkit/posts/sidebar";

import "./rightSidebar.css";

export interface RightSidebarCardConfig {
  order?: Array<
    "announcement" | "search" | "calendar" | "recentMoments" | "randomPosts" | "tagCloud"
  >;
  search?: boolean;
  calendar?: boolean;
  recentMoments?: boolean;
  randomPosts?: boolean;
  tagCloud?: boolean;
  announcement?: boolean;
}

export interface TagCloudItem {
  name: string;
  count: number;
  fontSize: number;
  color: string;
  href: string;
}

export interface RightSidebarProps {
  config?: RightSidebarCardConfig;
  posts?: SidebarPost[];
  moment?: SidebarMoment;
  tagCloudItems?: TagCloudItem[];
  /** 公告卡内容：宿主用 Astro named slot 传入（markdown 组件在该 slot 渲染） */
  announcement?: JSX.Element;
}

/** 全局搜索触发（原 is:inline 脚本选择器扫描 + window registry 清理，改为内联绑定） */
function openGlobalSearch(event: MouseEvent): void {
  event.preventDefault();
  document.querySelector<HTMLElement>("#search")?.click();
}

/** 卡片头（eyebrow + 标题 + 图标圆章），所有卡片复用 */
function CardHead(props: { eyebrow: string; title: string; icon: string }) {
  return (
    <div class="extra-card__head">
      <div>
        <p class="extra-card__eyebrow">{props.eyebrow}</p>
        <h3>{props.title}</h3>
      </div>
      <span class={`extra-card__icon ${props.icon}`} />
    </div>
  );
}

function AnnouncementCard(props: {
  eyebrow: string;
  title: string;
  icon: string;
  children?: JSX.Element;
}) {
  return (
    <section class="extra-card">
      <CardHead eyebrow={props.eyebrow} title={props.title} icon={props.icon} />
      <div class="extra-markdown">{props.children}</div>
    </section>
  );
}

function SearchCard(props: { eyebrow: string; title: string; icon: string; action: string }) {
  return (
    <section class="extra-card">
      <CardHead eyebrow={props.eyebrow} title={props.title} icon={props.icon} />
      <button
        type="button"
        class="extra-search-trigger"
        data-open-global-search
        onclick={openGlobalSearch}
      >
        <span class="extra-search-trigger__text">{props.action}</span>
        <span class="extra-search-trigger__icon i-ri-arrow-right-line" />
      </button>
    </section>
  );
}

function RecentMomentsCard(props: {
  eyebrow: string;
  title: string;
  icon: string;
  locale: string;
  moment: SidebarMoment;
}) {
  const formatDate = (date: Date): string =>
    formatContentDate(date, props.locale, { month: "2-digit", day: "2-digit" });
  return (
    <section class="extra-card">
      <CardHead eyebrow={props.eyebrow} title={props.title} icon={props.icon} />
      <ul class="extra-list">
        <li class="extra-list__item">
          <a href="/moments/" class="extra-list__link">
            <span class="extra-list__meta">{formatDate(props.moment.date)}</span>
            <span class="extra-list__title">{props.moment.excerpt}</span>
          </a>
        </li>
      </ul>
    </section>
  );
}

function RandomPostsCard(props: {
  eyebrow: string;
  title: string;
  icon: string;
  posts: SidebarPost[];
}) {
  // 构建时已打乱顺序。先用同一条卡片完成水合，再按本次访问抽选，保证链接和文案同步。
  const [post, setPost] = createSignal(props.posts[0]);
  onMount(() => setPost(sample(props.posts)));

  return (
    <section class="extra-card">
      <CardHead eyebrow={props.eyebrow} title={props.title} icon={props.icon} />
      <ul class="extra-list">
        <li class="extra-list__item">
          <a href={post().href} class="extra-list__link">
            <span class="extra-list__title">{post().title}</span>
            <span class="extra-list__desc">{post().description}</span>
          </a>
        </li>
      </ul>
    </section>
  );
}

function TagCloudCard(props: {
  eyebrow: string;
  title: string;
  icon: string;
  items: TagCloudItem[];
  browseAll: string;
}) {
  return (
    <section class="extra-card">
      <CardHead eyebrow={props.eyebrow} title={props.title} icon={props.icon} />
      <div class="extra-tag-cloud">
        <For each={props.items}>
          {(tag) => (
            <a
              href={tag.href}
              class="extra-tag-cloud__item"
              style={{
                "font-size": `${tag.fontSize}px`,
                color: tag.color,
              }}
              title={`${tag.name} (${tag.count})`}
            >
              #{tag.name}
            </a>
          )}
        </For>
      </div>
      <a href="/tags/" class="extra-card__footer-link">
        {props.browseAll}
      </a>
    </section>
  );
}

/**
 * 右侧栏（三栏布局的辅助栏）：卡片顺序可配、内容全静态 SSR 渲染。
 * 客户端交互由 Solid 生命周期管理：
 * - 随机文章从卡片摘要中重新抽取
 * - 搜索卡按钮 → 触发全局搜索面板（#search）
 * - SidebarCalendar onMount 后刷新 today 高亮（含跨月）
 * 宿主使用：<RightSidebar client:visible ... />，公告卡内容经 named slot 注入。
 */
export function RightSidebar(props: RightSidebarProps) {
  const { config = {}, posts = [], moment, tagCloudItems = [] } = props;

  const locale = currentLocale;
  const t = getT(locale);
  const order = createMemo(() => normalizeRightSidebarCardOrder(config.order));

  const showSearch = config.search === true;
  const showCalendar = config.calendar !== false;
  const showRecentMoments = config.recentMoments === true;
  const showRandomPosts = config.randomPosts === true;
  const showTagCloud = config.tagCloud === true;
  const showAnnouncement = config.announcement === true && Boolean(props.announcement);

  const hasContent =
    showAnnouncement ||
    showSearch ||
    showCalendar ||
    (showRecentMoments && moment) ||
    (showRandomPosts && posts.length > 0) ||
    (showTagCloud && tagCloudItems.length > 0);

  const renderCard = (key: string): JSX.Element | null => {
    switch (key) {
      case "announcement":
        return showAnnouncement ? (
          <AnnouncementCard
            eyebrow={t("sidebar.announcement.subtitle")}
            title={t("sidebar.announcement.title")}
            icon="i-ri-megaphone-line"
          >
            {props.announcement}
          </AnnouncementCard>
        ) : null;
      case "search":
        return showSearch ? (
          <SearchCard
            eyebrow={t("sidebar.search.subtitle")}
            title={t("sidebar.search.title")}
            icon="i-ri-search-line"
            action={t("sidebar.search.action")}
          />
        ) : null;
      case "calendar":
        return showCalendar ? <SidebarCalendar locale={locale} /> : null;
      case "recentMoments":
        return showRecentMoments && moment ? (
          <RecentMomentsCard
            eyebrow={t("sidebar.moments.subtitle")}
            title={t("sidebar.moments.title")}
            icon="i-ri-chat-quote-line"
            locale={locale}
            moment={moment}
          />
        ) : null;
      case "randomPosts":
        return showRandomPosts && posts.length > 0 ? (
          <RandomPostsCard
            eyebrow={t("sidebar.randomPosts.subtitle")}
            title={t("sidebar.randomPosts.title")}
            icon="i-ri-shuffle-line"
            posts={posts}
          />
        ) : null;
      case "tagCloud":
        return showTagCloud && tagCloudItems.length > 0 ? (
          <TagCloudCard
            eyebrow={t("sidebar.tagCloud.subtitle")}
            title={t("sidebar.tagCloud.title")}
            icon="i-ri-price-tag-3-line"
            items={tagCloudItems}
            browseAll={t("sidebar.tagCloud.browseAll")}
          />
        ) : null;
      default:
        return null;
    }
  };

  return (
    <aside class="layout-extra-column" aria-label="secondary sidebar" data-extra-sidebar>
      <div class="layout-extra-column__inner">
        <For each={order()}>{(cardKey) => renderCard(cardKey)}</For>

        <Show when={!hasContent}>
          <section class="extra-empty-card">
            <CardHead
              eyebrow={t("sidebar.extra.subtitle")}
              title={t("sidebar.extra.title")}
              icon="i-ri-layout-right-2-line"
            />
            <p class="extra-empty-card__text">{t("sidebar.extra.empty")}</p>
          </section>
        </Show>
      </div>
    </aside>
  );
}
