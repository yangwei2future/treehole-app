# Architecture Technology-Current Review

审查日期：2026-08-04  
审查对象：`ARCHITECTURE-SPINE.md`  
结论：**NEEDS CHANGES — 技术选择总体适配 Expo 57，但依赖所有权、Node 基线和测试栈尚未形成可复现安装。**

## Method

按以下优先级核验：

1. 根 `package-lock.json` 的已锁定精确版本；
2. Expo SDK 57 官方版本矩阵与官方测试文档；
3. 2026-08-04 的 npm registry 元数据（精确版本是否存在、latest、peer/engine）；
4. 非 npm 运行时使用仓库证据：`start.sh` 对 PostgreSQL 16 的声明。

执行过的只读检查包括：读取 lockfile `packages[node_modules/<name>].version`、`npm view <pkg>@<version> version peerDependencies engines`、`npm view <pkg> dist-tags.latest`。由于当前工作区尚未安装 `node_modules`，`npx expo install --check` 无法完成项目级兼容检查；应在正式安装后补跑。

官方依据：[Expo SDK version matrix](https://docs.expo.dev/versions/latest/)、[Expo unit testing](https://docs.expo.dev/develop/unit-testing/)、[Node release status](https://nodejs.org/en/about/previous-releases)。

## Version provenance matrix

| Architecture entry | Verified source | Current/adaptation assessment |
|---|---|---|
| Node.js `22.13.x LTS baseline` | Expo 57 官方最低 Node 为 `22.13.x`；RNTL 14 engine 为 `^22.13.0 || >=24`；RN 0.86.2 接受 `^22.13.0` | **Compatible, not reproducibly pinned.** 仓库无 `.nvmrc`/`.node-version`/`engines`，且 `22.13.x` 是最低线而非当前 22 LTS 最新安全补丁表达。 |
| Expo `57.0.9` | 根 lockfile 精确 `57.0.9`；registry 存在；当前 latest 为 `57.0.10` | **Correct for current repo.** 不应仅因 registry 出现 `57.0.10` 就绕过 lockfile 升级；如升级应由 `npx expo install` 整体校验。 |
| React `19.2.3` | 根 lockfile；Expo 57 官方矩阵 | **Exact match.** registry 的 React latest 已更高，但 Expo 配套版本优先，不能独立升级。 |
| React Native `0.86.2` | 根 lockfile；Expo 57 官方矩阵为 RN `0.86`；registry engine/peer 与 React 19.2.3、Node 22.13 匹配 | **Exact and compatible.** |
| React Native Web `0.21.2` | 根 lockfile；registry latest `0.21.2`；Expo 57 矩阵基线 `0.21.0` | **Compatible patch within Expo line.** |
| React Navigation Native `7.3.14` | 根 lockfile；registry latest；peer React ≥18.2 | **Compatible.** |
| Native Stack `7.18.6` | 根 lockfile；registry latest；需要 Native `^7.3.14`、screens ≥4、safe-area ≥4 | **Compatible** with locked screens 4.26.2 and safe-area 5.7.0. |
| Bottom Tabs `7.18.14` | 根 lockfile；registry latest；同上 peer | **Compatible.** |
| AsyncStorage `2.2.0` | 根 lockfile；registry 精确版本存在，peer 支持 RN <1.0；registry latest 已为 3.1.1 | **Correct for locked Expo project.** 不应擅自换 latest；使用 `npx expo install` 决定 SDK 57 版本。 |
| Express `5.2.1` | 根 lockfile；registry latest；Node ≥18 | **Package itself compatible, repository boundary inconsistent.** `server/package.json` 仍声明 `^4`。 |
| PostgreSQL `16` | `start.sh` 明确 `brew services start postgresql@16` | **Valid local baseline**, but not a package-lock fact. 架构应标注为 local/dev database baseline；托管版本仍 deferred。 |
| `pg 8.22.0` | 根 lockfile；registry latest；Node ≥16 | **Compatible.** `server/package.json` 只声明宽泛 `^8` 且无独立 lock。 |
| `jsonwebtoken 9.0.3` | 根 lockfile；registry latest；Node ≥12 | **Compatible.** server manifest 仅 `^9`，依赖所有权仍不一致。 |
| `bcryptjs 3.0.3` | 根 lockfile；registry latest | **Package compatible, repository boundary inconsistent.** `server/package.json` 仍声明 `^2`。 |
| `jest-expo 57.0.3` | 不在 lockfile；registry 当前 latest；peer 支持 Expo/RN，依赖 React renderer 19.2.3 与 Jest 29 系列组件 | **Compatible planned dependency, not installed.** |
| React Native Testing Library `14.0.1` | 不在 lockfile；registry 当前 latest；peer React ≥19、RN ≥0.78、Jest ≥29；Node `^22.13 || >=24` | **Compatible planned dependency, not installed.** Expo 官方推荐 `@testing-library/react-native`，而非 React 19 不支持的旧 `react-test-renderer` 直接测试方式。 |

Additional named runtime packages that are structurally required but omitted from the architecture Stack table:

- `react-native-safe-area-context` is locked at `5.7.0` and required by Navigation/safe-area decisions.
- `react-native-screens` is locked at `4.26.2` (manifest range `~4.26.0`) and required by native stack/bottom tabs.
- `react-dom` is locked at `19.2.3` and is part of the Web runtime.
- `expo-status-bar` is locked at `57.0.1` and is used by the current Expo project.

These are not invalid, but the Stack should distinguish “decision-bearing primary stack” from “required supporting runtime” so compatibility audits do not omit them.

## Findings

### 1. [High] Server dependency ownership is contradictory and non-reproducible

The architecture declares Express 5.2.1, pg 8.22.0, jsonwebtoken 9.0.3 and bcryptjs 3.0.3 from the root lockfile. Today `node server/src/index.js` resolves upward to root `node_modules`, so that is likely the actual runtime after a root install. However `server/package.json` declares Express `^4`, pg `^8`, bcryptjs `^2`, jsonwebtoken `^9` and has no server lockfile. Running `npm install` inside `server/` would silently change Express/bcryptjs major versions and shadow the root install.

This directly violates AD-6's stable server substrate and makes CI, local setup and production behavior dependent on where `npm install` was run.

**Required resolution (choose one):**

- Recommended for this modular monolith: make the root manifest/lock the only dependency owner, remove or neutralize the conflicting server manifest, and run server scripts from root; or
- Turn the repository into an explicit npm workspace and give `server/` a deliberate manifest resolved by the workspace root lock; or
- Make `server/` fully independent with its own lockfile and exact selected majors, then remove duplicate server packages from root.

After choosing, add a clean-install smoke test that prints/resolves Express and bcryptjs versions from `server/src`, then runs server tests. Do not start implementation while two major-version truths remain.

### 2. [High] The test architecture names valid packages but is not installable from the repository

AD-12 mandates `jest-expo` + Testing Library, and the Stack assigns exact versions, but neither appears in `package.json` or `package-lock.json`; there is no root test script or explicit Jest CLI/version. The proposed versions are current and peer-compatible, but they are registry research, not current project dependencies.

`jest-expo@57.0.3` carries Jest 29-family internals while registry Jest latest is a newer major. Installing an unconstrained `jest` latest can create a mixed toolchain. The architecture should require installation through the Expo-supported command from the official guide, commit the resulting exact lock, add `test` configuration/scripts, and then record the actual Jest version in the Stack. RNTL 14 requires Node 22.13+ or 24+, reinforcing the need for an enforced Node baseline.

**Acceptance:** a fresh root install can run one `jest-expo` smoke test and one `node --test` server test without global packages.

### 3. [High] Node is a documented minimum, not an enforced project runtime

The Expo 57 matrix validates Node `22.13.x` as the minimum and Node 22 remains LTS on the review date. But the repo has no `engines`, `.nvmrc`, `.node-version` or CI runtime. “22.13.x” can also be misread as freezing to that old minor rather than consuming maintained 22.x security patches.

Define the supported range as Node 22 LTS with minimum 22.13 (or an explicitly tested Node 24 LTS path), pin one current patch for local/CI reproducibility, and add `engines.node`. This also prevents accidental use of the machine's EOL Node 25 from becoming an undocumented baseline.

### 4. [Medium] Expo compatibility must be rechecked after installation, not inferred only from registry peers

The core matrix is sound: Expo 57 ↔ React 19.2.3 ↔ RN 0.86.2 ↔ RN Web 0.21.x, and Navigation peers fit the locked safe-area/screens packages. However peer ranges are intentionally broad and do not replace Expo's curated package map. After dependencies exist, run `npx expo install --check` and `npx expo-doctor`; install Expo/native packages via `npx expo install`, not raw “latest”.

### 5. [Medium] PostgreSQL 16 is appropriate but its provenance and portability should be explicit

PostgreSQL 16 comes from the macOS Homebrew `start.sh`, not from a lockfile. It is suitable for the planned SQL features (`timestamptz`, row locks, transactions, partial/unique constraints), but the architecture should call it “local development and CI schema-test baseline.” Provide a platform-neutral `DATABASE_URL` setup (preferably a documented container or CI service) so Linux CI and non-macOS contributors do not depend on Homebrew.

## Adaptation notes

- Express 5 is reasonable for the new app factory/service split; existing routes use simple patterns and do not expose an obvious path-pattern incompatibility. The risk is dependency ownership, not Express 5 itself. Async error behavior and error middleware should nevertheless be covered by tests during the rewrite.
- Node `node:test` for server code and Jest for Expo UI can coexist cleanly when scripts and file patterns are separated.
- AbortController is available in the selected modern Node/RN stack; no extra cancellation package is required.
- The external React Navigation packages are appropriate because this project uses explicit React Navigation, not Expo Router. Expo Router's SDK 57 restriction on importing external navigation packages does not apply unless the project migrates to Expo Router.
- AsyncStorage 2.2.0 is a deliberate Expo-compatible lock, even though registry latest is 3.x; “current” must not be confused with “latest major.”

## Verdict

The named client stack is current for the repository and compatible with Expo SDK 57. The architecture is **not yet a reproducible build substrate** because the server can resolve two different dependency major sets and the named test tools/Node baseline are not installed or enforced. Close Findings 1–3 before implementation readiness is marked PASS; Findings 4–5 can be closed during environment bootstrap.
