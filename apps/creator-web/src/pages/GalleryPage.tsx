import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PublicGame, GameMode, TaskType, GalleryGameSort, GalleryTaskSort } from '@rushpoint/shared';
import { searchGallery, searchTaskLibrary, duplicateGame, setPublicLike, loadPopularTags, listGames, getGame, updateGame, incrementTaskCopyCount } from '../services/calls';
import type { PublicTask, Stage, Task } from '@rushpoint/shared';
import { libraryTaskToTask } from '../lib/libraryTask';
import { addableGames, appendTaskToStages } from '../lib/galleryAddToGame';
import { deriveLikeView, applyOptimisticLike, reconcileLike, type LikeView } from '../lib/likeState';
import { Badge, Button, Card, EmptyState, Input, Skeleton, TagChips } from '../components/ui';
import { dialog } from '../components/dialog';
import { toast } from '../components/toast';
import { LoadingState } from '../components/LoadingState';
import GalleryMap, { type MapPoint } from '../components/GalleryMap';
import GalleryTaskDetailModal from '../components/GalleryTaskDetailModal';
import { visibleGalleryTags, tagDisplayLabel } from '../lib/galleryTags';
import GalleryGameDetailModal from '../components/GalleryGameDetailModal';
import { isValidCoord, isPlottablePublicTask, publicTaskMapCoverage, isCoarsePublicPoint, applyGalleryFacets } from '@rushpoint/shared';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { useT, useLanguage } from '../components/LanguageContext';
// The hand-authored mission bank, listed alongside published missions and kept in
// step with it automatically (change: mission-bank-in-library).
import { loadMissionBank } from '../lib/missionBank';
import { bankRowsFor, mergeLibraryRows, filterBankRowsByFacets, type LibraryRow } from '../lib/libraryBankRows';
import { Icon } from '../components/Icon';

// Fetch limits mirror the server HARD_CAPs in functions/src/gallery/index.ts
// (searchTaskLibrary: 100, searchGallery: 50) so the map/list cover as many
// missions/games as the backend will serve instead of the callable defaults.
const TASK_LIBRARY_FETCH_LIMIT = 100;
const GALLERY_FETCH_LIMIT = 50;

export default function GalleryPage() {
  const nav = useNavigate();
  const t = useT();
  const { lang } = useLanguage();
  const gl = t.gallery;
  const b = t.builder;
  // Localized labels so gallery cards never surface raw English enum values in a
  // Hebrew UI (mode + task type mirror the Builder's own labels).
  const MODE_LABEL: Record<string, string> = { individual: b.modeIndividual, team: b.modeTeam };
  const TASK_TYPE_LABEL: Record<string, string> = {
    field: b.typeField, self_report: b.typeSelfReport, smart_station: b.typeStation,
    photo: b.typePhoto, quiz: b.typeQuiz, numeric: b.typeNumeric,
    geofence: b.typeGeofence, sequence: b.typeSequence, survey: b.typeSurvey,
  };
  const [tab, setTab] = useState<'games' | 'tasks'>('games');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [q, setQ] = useState('');

  // ── Facet filters (change: gallery-facet-filters) ──
  // Held per tab so switching tabs never carries a games facet onto missions.
  // Empty strings / 0 are the IDENTITY value (no filter), matching the server's
  // `applyGalleryFacets`; only a set value narrows the popularity window.
  const [popularTags, setPopularTags] = useState<string[]>([]);
  const [gameTags, setGameTags] = useState<string[]>([]);
  const [gameMode, setGameMode] = useState<GameMode | ''>('');
  const [gameSort, setGameSort] = useState<GalleryGameSort>('popular');
  const [taskTags, setTaskTags] = useState<string[]>([]);
  const [taskType, setTaskType] = useState<TaskType | ''>('');
  const [taskDifficulty, setTaskDifficulty] = useState(0);          // 0 = any; else "at least N"
  const [taskLocation, setTaskLocation] = useState<'' | 'on' | 'off'>('');
  const [taskSort, setTaskSort] = useState<GalleryTaskSort>('popular');

  // Popular tags for the one-tap chip row. Fails SAFE: an empty list simply hides
  // the row (loadPopularTags never throws).
  // Internal and test tags (qa, spy, demo) never reach a creator (overnight UX 15.12).
  useEffect(() => { void loadPopularTags().then((tags) => setPopularTags(visibleGalleryTags(tags))); }, []);

  const activeTags = tab === 'games' ? gameTags : taskTags;
  const setActiveTags = tab === 'games' ? setGameTags : setTaskTags;
  const toggleTag = (tag: string) =>
    setActiveTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));

  // Whether the current tab carries any non-identity filter (drives the "clear" affordance).
  const filtersActive = tab === 'games'
    ? gameTags.length > 0 || gameMode !== '' || gameSort !== 'popular'
    : taskTags.length > 0 || taskType !== '' || taskDifficulty !== 0 || taskLocation !== '' || taskSort !== 'popular';
  function clearFilters() {
    if (tab === 'games') { setGameTags([]); setGameMode(''); setGameSort('popular'); }
    else { setTaskTags([]); setTaskType(''); setTaskDifficulty(0); setTaskLocation(''); setTaskSort('popular'); }
  }
  const [games, setGames] = useState<PublicGame[] | null>(null);
  const [tasks, setTasks] = useState<LibraryRow[] | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  // The mission whose full detail is open (change: gallery-mission-detail). The
  // whole sanitized document is already in `tasks`, so pressing a card opens the
  // detail from memory and fetches nothing.
  const [detailTask, setDetailTask] = useState<LibraryRow | null>(null);
  // The game whose full detail is open (change: gallery-game-card-preview). The
  // whole sanitized document is already in `games`, so pressing a card opens the
  // detail from memory and fetches nothing — the mission-card pattern, for games.
  const [detailGame, setDetailGame] = useState<PublicGame | null>(null);
  // Like state per item id, seeded from the search response's `likedIds` so the
  // heart renders correctly on first paint. All arithmetic lives in lib/likeState.
  const [likes, setLikes] = useState<Record<string, LikeView>>({});

  // Both tabs focus a card the same way; only the DOM id prefix differs.
  function focusCard(prefix: 'game' | 'task', id: string) {
    setFocusId(id);
    document.getElementById(`${prefix}-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  // A focus ring is scoped to the tab it was set from — otherwise focusing a
  // mission and switching to Games would light up an unrelated card that happens
  // to share the id space.
  useEffect(() => { setFocusId(null); }, [tab]);

  // Marker sets. The DECISION about what may be plotted is not made here: a task
  // is plottable only when the server published an area for it, and a
  // hidden-location task never gets one (change: task-library-map-view). We just
  // ask the shared, unit-tested predicate and read `approxLocation` — never the
  // deprecated exact `coordinates`.
  const gamePoints: MapPoint[] = (games ?? [])
    .filter((g) => g.approxLocation && isValidCoord(g.approxLocation.lat, g.approxLocation.lng))
    .map((g) => ({
      id: g.id,
      lat: g.approxLocation!.lat,
      lng: g.approxLocation!.lng,
      title: g.title,
      subtitle: `${gl.stages(g.stageCount)} · ${gl.plays(g.playCount)}`,
    }));

  const taskPoints: MapPoint[] = (tasks ?? [])
    .filter(isPlottablePublicTask)
    .map((tk) => ({
      id: tk.id,
      lat: tk.approxLocation!.lat,
      lng: tk.approxLocation!.lng,
      title: tk.title,
      subtitle: `${TASK_TYPE_LABEL[tk.type] ?? tk.type} · ${gl.metaPts(tk.pointValue)}`,
      // An ordinary task pin is now the EXACT authored point; only a hidden-location
      // pin sits on the coarse ~1 km grid (change: gallery-precise-task-location).
      approximate: isCoarsePublicPoint(tk.approxLocation),
    }));
  // The "approximate area" caption belongs on the tasks map only when at least one
  // pin really is coarse (a hidden-location mission); otherwise every pin is exact
  // and the disclaimer would misdescribe them.
  const anyCoarseTaskPin = taskPoints.some((p) => p.approximate);

  // WHICH empty state applies is a classification, not a length check
  // (change: public-task-area-visibility). A creator hit the case where every
  // result was a document published before the area rule existed: an empty map
  // zoomed to the whole region, under a list full of located missions, saying only
  // "none of these has a published area" — true, unexplained, and unactionable.
  // The classifier shares `isPlottablePublicTask` with the marker filter above, so
  // "none plottable" can never be claimed while a pin is on the map.
  // The map is a PUBLISHED-mission concept: a bank row is unplaced by design (the
  // creator drops its pin per event), so it is neither a pin nor evidence that
  // "nothing here has a published area". Coverage — which drives the
  // publish-your-game explainer — is judged over the published rows alone
  // (change: mission-bank-in-library).
  const taskCoverage = publicTaskMapCoverage((tasks ?? []).filter((tk) => !tk.bankKey));

  // Show the loading skeleton whenever a query is in flight (search-as-you-type).
  const [searching, setSearching] = useState(false);

  async function run() {
    setSearching(true);
    if (tab === 'games') setGames(null); else setTasks(null);
    try {
      if (tab === 'games') {
        const { games, likedIds } = await searchGallery({
          query: q, limit: GALLERY_FETCH_LIMIT,
          tags: gameTags.length ? gameTags : undefined,
          mode: gameMode || undefined,
          sort: gameSort,
        });
        setGames(games);
        setLikes((prev) => ({ ...prev, ...Object.fromEntries(games.map((g) => [g.id, deriveLikeView(g, likedIds)])) }));
      } else {
        const facets = {
          type: taskType || undefined,
          difficulty: taskDifficulty || undefined,
          hasLocation: taskLocation === '' ? undefined : taskLocation === 'on',
          sort: taskSort,
        };
        // The hand-authored bank is loaded alongside the published window and
        // merged into one ranked list (change: mission-bank-in-library). The bank
        // load never throws — it falls back to the bundled `TASK_BANK` — so it
        // cannot take the gallery search down with it, and it is usually a memo
        // hit rather than a read.
        const [{ tasks, likedIds }, bankEntries] = await Promise.all([
          searchTaskLibrary({
            query: q, limit: TASK_LIBRARY_FETCH_LIMIT,
            tags: taskTags.length ? taskTags : undefined,
            ...facets,
          }),
          loadMissionBank(),
        ]);
        // The published rows were faceted by the callable; the bank rows never
        // reach it, so the SAME shared pass is run over them here. `sort` is
        // deliberately left out — ordering is decided once, over the MERGED list.
        const bank = filterBankRowsByFacets(bankRowsFor(bankEntries, lang), {
          type: facets.type, difficulty: facets.difficulty, hasLocation: facets.hasLocation,
          tags: taskTags,
        });
        const merged = mergeLibraryRows(tasks as LibraryRow[], bank, q);
        // ORDERING, and why this is not simply the server's post-rank sort.
        //
        // `searchTaskLibrary` ranks by relevance and then re-sorts by `sort`, so
        // its default ('popular') overrides relevance even while the creator is
        // typing. On the server that is invisible — every row there has a real
        // popularity score. Here it would be decisive: a bank row scores 0 on
        // every engagement term by construction, so a blanket popularity re-sort
        // would pin the entire bank below every published mission no matter how
        // exactly a search matched it, which is the one thing this change exists
        // to prevent.
        //
        // So an EXPLICIT sort choice is honoured verbatim, and the default is
        // left to the merge — which is pure popularity order when there is no
        // query (identical to before) and relevance-first when there is, exactly
        // as `rankGalleryResults` argues for and as this tab's own "sorted by
        // best match" label already promises.
        setTasks(taskSort === 'popular' ? merged : applyGalleryFacets(merged, { sort: taskSort }, 'task'));
        // Only published missions have a like document. A bank row has no
        // `publicTasks` id to like, so it is deliberately absent from this map and
        // its card renders no like control.
        setLikes((prev) => ({ ...prev, ...Object.fromEntries(tasks.map((tk) => [tk.id, deriveLikeView(tk, likedIds)])) }));
      }
    } catch (e) {
      // A failed search must not hang the gallery on an eternal spinner: surface a
      // FRIENDLY, localized message and settle to an empty result the user can retry
      // from. Never echo the raw server error to the user — a Firebase callable
      // failure carries a dev-facing code as its message (e.g. "INTERNAL"), which is
      // meaningless (and untranslated) to a creator. Keep the real error in the
      // console for diagnosis.
      console.warn('gallery search failed', e);
      await dialog.alert(t.gallery.searchFailed);
      if (tab === 'games') setGames([]); else setTasks([]);
    } finally { setSearching(false); }
  }
  // Re-entrancy guard (change: wave-b/async-action-guard) for the explicit search
  // button / Enter key, so hammering them can't stack overlapping searchGallery
  // calls whose results then land out of order.
  // The debounce effect below deliberately keeps calling the RAW `run`: a guard
  // there would silently drop the newest query whenever a slow search was still in
  // flight, leaving the results stale behind what the user typed.
  const searchAction = useAsyncAction(run);
  const runRef = useRef(run);
  runRef.current = run;

  // Reload when the tab changes AND debounce search-as-you-type on the query.
  // A single 350ms debounce covers both first mount and every keystroke, so we
  // never double-fetch; Enter / the button still fire immediately via run().
  // Every facet is in the dep array so changing a filter re-runs the debounced
  // search exactly like a keystroke does.
  useEffect(() => {
    const id = setTimeout(() => void runRef.current(), 350);
    return () => clearTimeout(id);
  }, [q, tab, gameTags, gameMode, gameSort, taskTags, taskType, taskDifficulty, taskLocation, taskSort, lang]);

  async function copy(g: PublicGame) {
    try {
      const { gameId } = await duplicateGame({ gameId: g.id, sourceOwnerUid: g.ownerUid });
      nav(`/build/${gameId}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : gl.copyFailed); }
  }
  // Keyed by game id: copying one gallery card must not block a different card.
  const copyAction = useAsyncAction(copy, (g: PublicGame) => g.id);

  // Optimistic like toggle. The server call is a desired-END-STATE setter, so a
  // double tap is a no-op on both sides; the response is authoritative and
  // replaces the optimistic guess. On failure we roll back to what we had.
  async function toggleLike(arg: { kind: 'game' | 'task'; id: string }) {
    const before = likes[arg.id] ?? { liked: false, likeCount: 0 };
    const next = applyOptimisticLike(before, !before.liked);
    if (next === before) return;
    setLikes((prev) => ({ ...prev, [arg.id]: next }));
    try {
      const res = await setPublicLike({ kind: arg.kind, itemId: arg.id, liked: next.liked });
      setLikes((prev) => ({ ...prev, [arg.id]: reconcileLike(res) }));
    } catch (e) {
      setLikes((prev) => ({ ...prev, [arg.id]: before }));
      toast.error(e instanceof Error ? e.message : gl.likeFailed);
    }
  }
  const likeAction = useAsyncAction(toggleLike, (arg: { id: string }) => arg.id);
  // Bound once here rather than declared inside the render body: a component
  // defined inline is a NEW type on every render and would remount (and drop
  // focus) on every keystroke of the search box.
  const likeProps = (kind: 'game' | 'task', id: string) => ({
    kind, id, gl,
    view: likes[id] ?? { liked: false, likeCount: 0 },
    busy: likeAction.isBusy(id),
    onToggle: () => void likeAction.run({ kind, id }),
  });


  // "Add to a game" straight from the mission detail (overnight UX 15.12). The
  // detail used to end in "open the library inside the Builder", so a creator who
  // found a mission here had to find it a second time there. Same two sources the
  // Builder's library uses: a bank row runs its own build(), a published row is
  // rebuilt by libraryTaskToTask (approximate area only, never the exact pin).
  // The game is re-read right before the write so nothing stale is saved back.
  async function addTaskToGame(row: LibraryRow, game: { id: string; title: string }): Promise<void> {
    let task: Task | null = null;
    if (row.bankKey) {
      const entry = (await loadMissionBank()).find((e) => e.key === row.bankKey);
      task = entry ? entry.build() : null;
    } else {
      task = libraryTaskToTask(row as PublicTask);
    }
    if (!task) throw new Error(gl.detailAddFailed);
    const { game: fresh } = await getGame({ gameId: game.id });
    const next = appendTaskToStages(fresh.stages, task);
    if (!next) throw new Error(gl.detailAddFailed);
    await updateGame({ gameId: game.id, stages: next.stages as Stage[] });
    if (!row.bankKey) incrementTaskCopyCount({ publicTaskId: row.id }).catch(() => undefined);
    toast.success(gl.detailAdded(game.title || t.dashboard.untitledGame));
    setDetailTask(null);
    nav(`/build/${game.id}`);
  }
  return (
    <div className="max-w-6xl mx-auto animate-fade-up">
      <header className="mb-6">
        <h1 className="font-brand text-3xl font-extrabold tracking-tight text-[--ink-1]">{gl.title}</h1>
        <p className="text-[--ink-3] text-sm mt-1.5 max-w-lg leading-relaxed">{gl.subtitle}</p>
      </header>

      {/* Toolbar: source tabs + list/map view toggle (both tabs) */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="inline-flex gap-1 rounded-xl border border-[--rp-border] bg-[--surface-0]/70 dark:bg-white/[0.03] p-1">
          {(['games', 'tasks'] as const).map((tb) => (
            <button key={tb} onClick={() => setTab(tb)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                tab === tb ? 'bg-rp-fire/12 text-ink-fire' : 'text-[--ink-3] hover:text-[--ink-1]'}`}>
              {tb === 'games' ? gl.tabGames : gl.tabTasks}
            </button>
          ))}
        </div>
        <div className="ms-auto inline-flex gap-1 rounded-xl border border-[--rp-border] bg-[--surface-0]/70 dark:bg-white/[0.03] p-1">
          {(['list', 'map'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                view === v ? 'bg-rp-fire/12 text-ink-fire' : 'text-[--ink-3] hover:text-[--ink-1]'}`}>
              {v === 'list' ? gl.viewList : gl.viewMap}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={gl.searchPlaceholder}
          onKeyDown={(e) => { if (e.key === 'Enter') void searchAction.run(); }} />
      </div>

      {/* Compact facet filter bar (change: gallery-facet-filters). Facets are held
          per tab and threaded into run(); the debounce effect re-runs on any change. */}
      <div className="mb-5 flex flex-col gap-3">
        {popularTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-[--ink-3] me-1">{gl.filterPopularTags}</span>
            {popularTags.map((tag) => {
              const on = activeTags.includes(tag);
              return (
                <button key={tag} type="button" onClick={() => toggleTag(tag)} aria-pressed={on}
                  className={`rounded-full border px-2.5 py-0.5 text-[13px] font-semibold transition-colors ${
                    on ? 'border-rp-fire/40 bg-rp-fire/12 text-ink-fire'
                       : 'border-[--rp-border] text-[--ink-3] hover:text-[--ink-1]'}`}>
                  {tagDisplayLabel(tag)}
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'games' ? (
            <>
              <FacetSelect label={gl.filterMode} value={gameMode} onChange={(v) => setGameMode(v as GameMode | '')}
                options={[{ value: '', label: gl.filterAny }, { value: 'individual', label: MODE_LABEL.individual }, { value: 'team', label: MODE_LABEL.team }]} />
              <FacetSelect label={gl.filterSort} value={gameSort} onChange={(v) => setGameSort(v as GalleryGameSort)}
                title={q.trim() ? gl.sortedByMatch : gl.sortedByPopular}
                options={[{ value: 'popular', label: gl.sortPopular }, { value: 'newest', label: gl.sortNewest }, { value: 'plays', label: gl.sortPlays }]} />
            </>
          ) : (
            <>
              <FacetSelect label={gl.filterType} value={taskType} onChange={(v) => setTaskType(v as TaskType | '')}
                options={[{ value: '', label: gl.filterAny }, ...Object.keys(TASK_TYPE_LABEL).map((k) => ({ value: k, label: TASK_TYPE_LABEL[k] }))]} />
              <FacetSelect label={gl.filterDifficulty} value={String(taskDifficulty)} onChange={(v) => setTaskDifficulty(Number(v))}
                options={[{ value: '0', label: gl.filterAny }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: gl.filterDifficultyAtLeast(n) }))]} />
              <FacetSelect label={gl.filterLocation} value={taskLocation} onChange={(v) => setTaskLocation(v as '' | 'on' | 'off')}
                options={[{ value: '', label: gl.filterAny }, { value: 'on', label: gl.filterLocOnMap }, { value: 'off', label: gl.filterLocAnywhere }]} />
              <FacetSelect label={gl.filterSort} value={taskSort} onChange={(v) => setTaskSort(v as GalleryTaskSort)}
                title={q.trim() ? gl.sortedByMatch : gl.sortedByPopular}
                options={[{ value: 'popular', label: gl.sortPopular }, { value: 'newest', label: gl.sortNewest }, { value: 'copies', label: gl.sortCopies }]} />
            </>
          )}
          {filtersActive && (
            <button type="button" onClick={clearFilters}
              className="text-[13px] font-semibold text-[--ink-3] underline-offset-2 hover:text-ink-fire hover:underline">
              {gl.filterClear}
            </button>
          )}
        </div>
      </div>

      {tab === 'games' && view === 'map' && games && games.length > 0 && (
        <div className="mb-4">
          <GalleryMap points={gamePoints} onSelect={(id) => focusCard('game', id)}
            emptyLabel={gl.noLocatedGames} className="h-72" />
        </div>
      )}

      {/* Mission library map (change: task-library-map-view). Renders whenever the
          tab has results — including when NONE are plottable, so the creator gets
          the explicit "nothing to show" state instead of a blank slot they would
          read as a broken map. */}
      {tab === 'tasks' && view === 'map' && tasks && tasks.length > 0 && (
        <div className="mb-4">
          <GalleryMap points={taskPoints} onSelect={(id) => focusCard('task', id)}
            emptyLabel={gl.noLocatedTasks}
            emptyDetail={taskCoverage === 'none-plottable' ? gl.noLocatedTasksHelp : undefined}
            notice={anyCoarseTaskPin ? gl.approxPinsNote : undefined}
            markerColor="#f59e0b" className="h-72" />
        </div>
      )}

      {tab === 'games' && ((!games || searching) ? (
        <><LoadingState messages={gl.loadingGames} /><CardSkeletonGrid /></>
      ) : games.length === 0 ? (
        <EmptyState icon="search" title={gl.emptyTitle} body={gl.emptyText}
          action={q ? <Button variant="ghost" onClick={() => setQ('')}>{gl.clearSearch}</Button> : undefined} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {games.map((pg) => (
            <Card key={pg.id} className={`scroll-mt-20 transition ${focusId === pg.id ? 'ring-2 ring-rp-fire' : ''}`}>
              {/* Pressing a game card opens its full read-only detail (change:
                  gallery-game-card-preview) — the mission-card affordance, for
                  games. A role="button" div, not a <button>: the card contains the
                  interactive like + Copy controls, and nested interactive content
                  inside a <button> is invalid HTML and keyboard-unreachable. */}
              <div
                role="button"
                tabIndex={0}
                aria-label={pg.title}
                onClick={() => setDetailGame(pg)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetailGame(pg); }
                }}
                className="p-4 flex flex-col gap-2.5 h-full cursor-pointer rounded-2xl
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60"
              >
                <div id={`game-${pg.id}`} className="flex items-start justify-between gap-2">
                  <h3 className="font-brand font-bold text-[--ink-1] leading-snug flex-1">{pg.title}</h3>
                  <Badge color="cyan">{MODE_LABEL[pg.mode] ?? pg.mode}</Badge>
                </div>
                <p className="text-xs text-[--ink-3] line-clamp-2 min-h-[2rem] leading-relaxed">{pg.description}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[--ink-3] font-medium">
                  <span>{gl.stages(pg.stageCount)}</span>
                  <span className="w-1 h-1 rounded-full bg-[--rp-border] inline-block" />
                  <span>{gl.tasks(pg.taskCount)}</span>
                  <span className="w-1 h-1 rounded-full bg-[--rp-border] inline-block" />
                  <span>{gl.estMinutes(pg.estimatedTotalMinutes)}</span>
                  <span className="w-1 h-1 rounded-full bg-[--rp-border] inline-block" />
                  <span>{gl.plays(pg.playCount)}</span>
                </div>
                {/* Tags (change: game-task-tags) — publicGames has carried them since
                    the gallery existed; nothing had ever rendered them. */}
                <TagChips tags={visibleGalleryTags(pg.tags).map(tagDisplayLabel)} more={gl.moreTags} />
                <div><LikeButton {...likeProps('game', pg.id)} /></div>
                {pg.approxLocation?.label && <span className="text-[13px] text-[--ink-3] inline-flex items-center gap-1"><Icon name="pin" className="w-3.5 h-3.5" />{pg.approxLocation.label}</span>}
                {/* stopPropagation so a Copy tap duplicates the game WITHOUT also
                    opening the detail behind it. */}
                <Button disabled={copyAction.busy} loading={copyAction.isBusy(pg.id)} className="mt-auto !py-2 !text-xs !font-semibold" onClick={(e) => { e.stopPropagation(); void copyAction.run(pg); }}>{gl.copyBtn}</Button>
              </div>
            </Card>
          ))}
        </div>
      ))}

      {tab === 'tasks' && ((!tasks || searching) ? (
        <><LoadingState messages={gl.loadingTasks} /><CardSkeletonGrid /></>
      ) : tasks.length === 0 ? (
        <EmptyState icon="search" title={gl.emptyTasksTitle} body={gl.emptyTasksText}
          action={q ? <Button variant="ghost" onClick={() => setQ('')}>{gl.clearSearch}</Button> : undefined} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tasks.map((tk) => (
            <Card key={tk.id} className={`scroll-mt-20 transition ${focusId === tk.id ? 'ring-2 ring-rp-fire' : ''}`}>
              {/* Pressing a mission opens its full detail (change:
                  gallery-mission-detail). A role="button" div, not a <button>: the
                  card contains the interactive like control, and nested
                  interactive content inside a <button> is invalid HTML and
                  unreachable by keyboard in Safari. */}
              <div
                role="button"
                tabIndex={0}
                aria-label={tk.title}
                onClick={() => setDetailTask(tk)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetailTask(tk); }
                }}
                className="p-4 flex flex-col gap-2.5 h-full cursor-pointer rounded-2xl
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60"
              >
                <div className="flex items-start gap-2">
                  <h3 id={`task-${tk.id}`} className="flex-1 font-brand font-bold text-sm text-[--ink-1] leading-snug" dir="auto">{tk.title}</h3>
                  {/* Where the mission comes from — the meta line and footer below
                      carry no copies, no author and no source game for a bank
                      mission, and a row with all three blank reads as broken
                      (change: mission-bank-in-library). */}
                  {tk.bankKey && (
                    <span title={gl.bankRowBadgeHelp}
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold
                        bg-rp-fire/10 text-rp-fire border border-rp-fire/25">
                      {gl.bankRowBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[--ink-3] line-clamp-2 min-h-[2rem] leading-relaxed" dir="auto">{tk.description}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[--ink-3] font-medium">
                  <span>{TASK_TYPE_LABEL[tk.type] ?? tk.type}</span>
                  <span className="w-1 h-1 rounded-full bg-[--rp-border] inline-block" />
                  <span>{gl.metaDiff(tk.difficulty)}</span>
                  <span className="w-1 h-1 rounded-full bg-[--rp-border] inline-block" />
                  <span>{gl.metaPts(tk.pointValue)}</span>
                  {!tk.bankKey && <>
                    <span className="w-1 h-1 rounded-full bg-[--rp-border] inline-block" />
                    <span>{gl.metaCopies(tk.copyCount)}</span>
                  </>}
                </div>
                {/* Tags (change: game-task-tags) — searchTaskLibrary already returns
                    them; TaskLibrary only ever copied them into the new task. */}
                <TagChips tags={visibleGalleryTags(tk.tags).map(tagDisplayLabel)} more={gl.moreTags} />
                <div className="flex items-center justify-between gap-2 mt-auto">
                  {/* A bank mission has no source game and nothing to like — its
                      footer says what it is instead of showing two empty controls. */}
                  <span className="text-[13px] text-[--ink-3]" dir="auto">
                    {tk.bankKey ? gl.bankRowSource : gl.from(tk.sourceGameTitle ?? '')}
                  </span>
                  {!tk.bankKey && <LikeButton {...likeProps('task', tk.id)} />}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ))}

      {detailTask && (
        <GalleryTaskDetailModal
          task={detailTask}
          onClose={() => setDetailTask(null)}
          loadGames={async () => addableGames((await listGames()).games).map((g) => ({ id: g.id, title: g.title }))}
          onAddToGame={(game) => addTaskToGame(detailTask, game)}
        />
      )}

      {detailGame && (
        <GalleryGameDetailModal
          game={detailGame}
          onClose={() => setDetailGame(null)}
          onCopy={() => void copyAction.run(detailGame)}
          copyBusy={copyAction.isBusy(detailGame.id)}
        />
      )}
    </div>
  );
}

/**
 * Like affordance for one gallery card (change: gallery-popularity-ranking).
 * Presentational only: it renders the `view` it is given and reports taps — all
 * the arithmetic lives in lib/likeState so it can be unit tested.
 */
function LikeButton({ view, busy, gl, onToggle }: {
  kind: 'game' | 'task';
  id: string;
  view: LikeView;
  busy: boolean;
  gl: { likeAdd: string; likeRemove: string; likes: (n: number) => string };
  onToggle: () => void;
}) {
  const label = view.liked ? gl.likeRemove : gl.likeAdd;
  return (
    <button
      type="button"
      // The mission card around this button is itself pressable (it opens the
      // detail), so a like must stop here or every heart tap would also open a
      // modal on top of the card the creator was scanning.
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      onKeyDown={(e) => e.stopPropagation()}
      disabled={busy}
      aria-pressed={view.liked}
      aria-label={label}
      title={label}
      className={`inline-flex items-center gap-1 rounded-full border border-[--rp-border] px-2 py-0.5 text-[13px] font-semibold transition-colors disabled:opacity-60 ${
        view.liked ? 'bg-rp-fire/12 text-ink-fire' : 'text-[--ink-3] hover:text-[--ink-1]'}`}
    >
      <Icon name="heart" className={view.liked ? 'w-4 h-4 fill-current' : 'w-4 h-4'} />
      <span>{gl.likes(view.likeCount)}</span>
    </button>
  );
}

/**
 * One compact labeled facet dropdown for the gallery filter bar
 * (change: gallery-facet-filters). Presentational: every visible string is passed
 * in already localized, so no UI copy is hardcoded here.
 */
function FacetSelect({ label, value, onChange, options, title }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  // Optional hover/focus tooltip — used to keep the "sorted by…" explanation
  // discoverable on the Sort control without a persistent caption row.
  title?: string;
}) {
  return (
    <label title={title} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[--ink-3]">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-[--rp-border] bg-[--surface-0]/70 dark:bg-white/[0.03] px-2 py-1 text-xs font-medium text-[--ink-1] focus:outline-none focus-visible:ring-2 focus-visible:ring-rp-fire/60">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function CardSkeletonGrid() {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <Card key={i} className="p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-5 w-12" />
          </div>
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-9 w-full mt-1" />
        </Card>
      ))}
    </div>
  );
}
