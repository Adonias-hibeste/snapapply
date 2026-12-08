# Design system

SnapApply is a personal productivity tool. It should feel calm, sharp and quick: dense enough
for daily use, with one warm accent that is its own.

## Principles

- Content first. Messages and statuses carry the screen, chrome stays quiet.
- Flat surfaces with hairline borders. Glass only on overlays and sheets.
- Colour means something. The accent marks the one main action, status colours mark status.
- Every state is designed: loading, empty, error, success.
- No gradient blobs, no emoji in the UI, no sparkle icons, no placeholder text or images.

## Colour

Tokens are CSS variables. Inside Telegram the neutrals map to Telegram's theme parameters
(`--tg-theme-bg-color` and others), so the app matches the user's Telegram theme. The accent stays SnapApply amber.

| Token          | Dark      | Light     | Use                                    |
| -------------- | --------- | --------- | -------------------------------------- |
| `--bg`         | `#0E0F11` | `#FAFAF9` | Page                                   |
| `--surface`    | `#16181B` | `#FFFFFF` | Cards, columns                         |
| `--surface-2`  | `#1E2024` | `#F4F4F2` | Hover, inputs                          |
| `--border`     | `#2A2D32` | `#E4E4E0` | Hairlines, 1 px                        |
| `--text`       | `#EDEDEC` | `#1A1B1E` | Body                                   |
| `--text-muted` | `#9A9DA3` | `#61646B` | Labels, meta                           |
| `--accent`     | `#F5A524` | `#C77D0A` | Primary action, focus ring, active tab |
| `--accent-fg`  | `#1A1205` | `#FFFFFF` | Text on accent                         |
| `--success`    | `#3FB27F` | `#1F8A5B` | Offer, passed checks                   |
| `--info`       | `#5B9BF0` | `#2F6FD0` | Sent, replied                          |
| `--warning`    | `#E3B341` | `#A86F00` | Follow-up due, fixed checks            |
| `--danger`     | `#E5534B` | `#C2372F` | Rejected, failed checks, errors        |

Status mapping: drafted uses muted, sent and replied use info, interview uses accent, offer uses success,
rejected uses danger. Every text and background pair meets WCAG AA (4.5:1 for body, 3:1 for large
text and icons). Status is never shown by colour alone. A label or icon goes with it.

## Type

- UI: Inter, with `font-feature-settings: "cv11", "ss01"`.
- Numbers, dates, costs and IDs: JetBrains Mono with tabular numerals.

| Step    | Size / line height | Weight | Use                                            |
| ------- | ------------------ | ------ | ---------------------------------------------- |
| Display | 28 / 34            | 600    | Page titles on desktop                         |
| Title   | 20 / 28            | 600    | Page titles on mobile, sheet titles            |
| Heading | 16 / 24            | 600    | Card and section headings                      |
| Body    | 14 / 22            | 400    | Default                                        |
| Small   | 13 / 20            | 400    | Meta, table cells                              |
| Caption | 12 / 16            | 500    | Labels, badges, uppercase with 0.04em tracking |

## Space, radius, elevation

- 4 px base grid: 4, 8, 12, 16, 24, 32, 48, 64.
- Radius: 6 for inputs and badges, 10 for cards and buttons, 16 for sheets and dialogs.
- Elevation: none on flat surfaces. Overlays use a 1 px border, a soft shadow and
  `backdrop-filter: blur(16px)` on a translucent surface.
- Layout: mobile first. Single column under 768 px, sidebar and content from 1024 px, content
  max width 1200 px. Tested at 390x844 inside Telegram, 1440x900 and 1920x1080.

## Motion

- Framer Motion, 150 to 250 ms, `ease-out` for entering and `ease-in` for leaving.
- Only opacity and transform. Cards lift 2 px while dragged. Sheets slide up 16 px and fade in.
- `prefers-reduced-motion` turns every transition into an instant change.

## Icons

Lucide, 16 px in dense UI and 20 px in navigation, 1.75 stroke, `currentColor`. Icon-only buttons
always have an `aria-label` and a tooltip.

## Components

Button (primary, secondary, ghost, danger; sm and md), IconButton, Input, Textarea, Select,
Checkbox, Switch, Badge (status), Tabs, Segmented control, Card, Table, Kanban column and card,
Sheet (mobile) and Dialog (desktop), Toast, Tooltip, Skeleton, Empty state, Error state with
Retry, Stat tile, Chart, Timeline, Code-style copy block, Command menu (desktop, Cmd K).

## Accessibility

- Every control can be reached and used by keyboard, in visible order.
- Focus ring: 2 px accent outline with 2 px offset, never removed.
- Hit targets at least 44 px on touch.
- Drag and drop always has a keyboard and menu alternative ("Move to…").
- Live regions announce saves, errors and status changes.

## Writing in the UI

Plain, short, sentence case. Correct punctuation. Say what happened and what to do next:
"Couldn't load applications. Check your connection and try again." Never "Oops".
