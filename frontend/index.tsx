import { definePlugin, playSectionClasses, TextField } from 'millennium';
import { log, renderComponent, waitForElement } from './utils';
import { onPopupCreate, onLocationChange, PopupType } from 'steambrew-utils/watchers';

const parentSelector = `.${playSectionClasses.GameStatsSection}`;
const anchorSelector = `.${playSectionClasses.GameStat}.${playSectionClasses.Playtime}`;
const playButtonSelector = `.${playSectionClasses.ActionSection} [role="button"]`;
const targetWaitSelector = `${parentSelector} ${anchorSelector}, ${playButtonSelector}`;

async function patch(window: Window, appId: number) {
	const details = globalThis.window.appDetailsStore.GetAppDetails(appId);
	if(!details) {
		log(`App details not found for appId: ${appId}. Skipping rendering.`);
		return;
	}
	await renderLaunchOptionsShortcut(window, appId);
}

function findVisibleStatsTarget(
    window: Window,
): { parent: Element; anchor: Element } | undefined {
    const achievementsSelector = `.${playSectionClasses.MiniAchievements}`;
    const candidates: Array<{
        parent: Element;
        anchor: Element;
        top: number;
        hasAchievements: boolean;
    }> = [];

    for (const parent of Array.from(
        window.document.querySelectorAll(parentSelector),
    )) {
        const anchor = parent.querySelector(anchorSelector);
        if (!anchor) continue;

        const rect = anchor.getBoundingClientRect();
        if (
            rect.width === 0 ||
            rect.height === 0 ||
            rect.right <= 0 ||
            rect.bottom <= 0 ||
            rect.left >= window.innerWidth ||
            rect.top >= window.innerHeight
        ) {
            continue;
        }

        candidates.push({
            parent,
            anchor,
            top: rect.top,
            hasAchievements: !!parent.querySelector(achievementsSelector),
        });
    }

    if (candidates.length > 0) {
        const withAchievements = candidates.filter(
            (candidate) => candidate.hasAchievements,
        );
        const pool = withAchievements.length > 0 ? withAchievements : candidates;
        const target = pool.reduce((lowest, candidate) =>
            candidate.top > lowest.top ? candidate : lowest,
        );

        return { parent: target.parent, anchor: target.anchor };
    }

    const playButtonCandidates = Array.from(
        window.document.querySelectorAll(playButtonSelector),
    )
        .map((button) => ({
            button,
            rect: button.getBoundingClientRect(),
        }))
        .filter(({ button, rect }) =>
            !!button.textContent?.trim() &&
            rect.width > 0 &&
            rect.height > 0 &&
            rect.right > 0 &&
            rect.bottom > 0 &&
            rect.left < window.innerWidth &&
            rect.top < window.innerHeight
        );

    if (playButtonCandidates.length === 0) return undefined;

    const selected = playButtonCandidates.reduce((lowest, candidate) =>
        candidate.rect.top > lowest.rect.top ? candidate : lowest,
    );
    const parent = selected.button.parentElement;

    if (!parent) return undefined;

    return { parent, anchor: selected.button };
}

async function renderLaunchOptionsShortcut(window: Window, appId: number) {
	const localizationManager = globalThis.window.LocalizationManager as
		Window["LocalizationManager"] & {
			LocalizeString(token: string): string;
		};
	const token = "AppProperties_LaunchOptionsSection";
	const label = localizationManager.LocalizeString(`#${token}`);
	const launchOptionsLabel =
		label && label !== `#${token}`
			? label
			: localizationManager.m_mapTokens.get(token) ??
				localizationManager.m_mapFallbackTokens.get(token) ??
				"LAUNCH OPTIONS";

	const appDetails = globalThis.window.appDetailsStore.GetAppDetails(appId);
	let strOptions = appDetails ? appDetails.strLaunchOptions : "";
	const PlayBar = playSectionClasses;
	
	const inputSelector = `#launch-options-input-${appId}`;
	const shortcut = (
		<div className={PlayBar.GameStatRight}>
			<div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "4px" }}>
				<div 
					className={PlayBar.PlayBarLabel}
					ref={(labelElement) => {
						if (!labelElement) return;

						const field = labelElement.parentElement?.querySelector<HTMLElement>(
							inputSelector,
						);

						if (field) {
							field.style.width = `${labelElement.getBoundingClientRect().width}px`;
						}
					}}
				>
					{launchOptionsLabel}
				</div>
				<TextField 
					id={`launch-options-input-${appId}`}
					onChange={(e) => { 
						globalThis.window.SteamClient.Apps.SetAppLaunchOptions(appId, e.currentTarget.value);
					}}
					spellCheck="false" 
					style={{
						width: "150px",
						height: "12px",
						fontSize: "12px",
						boxSizing: "border-box",
						fontFamily: "\"Motiva Sans\", Arial, Helvetica, sans-serif",
						color: "hsla(0, 0%, 100%, .52)",
						background: "rgba(59, 63, 72, 0.5)",
					}}
					
					defaultValue={strOptions}
				/>
			</div>
		</div>
	);

	const candidate = await waitForElement(
		window.document.documentElement,
		targetWaitSelector,
	);

	if (!candidate) {
		log("No stats section with a Play Time anchor or Play button anchor was found. Skipping rendering.");
		return;
	}

	const target = findVisibleStatsTarget(window);
	if (!target) {
		log("No visible stats section with a Play Time anchor or Play button anchor was found. Skipping rendering.");
		return;
	}

	const { parent, anchor } = target;

	

	if (parent.querySelector(inputSelector)) {
		log("Launch options input already exists. Skipping rendering.");
		return;
	}

	const shortcutContainerClass = `${PlayBar.GameStat} ${PlayBar.LastPlayed} Panel`;
	renderComponent(parent, shortcut, anchor, shortcutContainerClass);
}

function initializePlugin(): () => void {
	let unregisterLocChange: (() => void) | undefined;
	const { Unregister: unregisterCreate } = onPopupCreate((popup, type) => {
		const pw = popup?.window ?? undefined;
		if (!pw)
		{
			log("The popup window was not available.");
			return;
		}

		if (type !== PopupType.Desktop && type !== PopupType.Gamepad)
		{
			log('Ignoring invalid popup type: ', type);
			return;
		}

		unregisterLocChange = onLocationChange(
			() => {
				if (type === PopupType.Desktop) {
					return Reflect.get(globalThis, "MainWindowBrowserManager")?.m_lastLocation;
				}
				else {
					return pw.opener?.location;
				}
			},
			async ({ pathname }) => {
				if (!pathname.startsWith("/library/app/")) {
					return;
				} 

				const appId = Number(pathname.split("/")[3]);
				if (Number.isNaN(appId)) return;

				await patch(pw, appId);
				window.SteamClient.Apps.RegisterForAppDetails(appId, (app) => {
					const launchOptionsInput = pw.document.querySelector<HTMLInputElement>(
						`#launch-options-input-${app.unAppID}`,
					);

					if (!launchOptionsInput) {
						log('Launch options input not found in AppDetailsOverviewPanel.');
						return;
					}

					launchOptionsInput.value = app?.strLaunchOptions ?? "";
				});
			},
		);
  	});
	
	log('Frontend initialized');
	
	return () => {
		unregisterCreate?.();
		unregisterLocChange?.();
	};
}

export default definePlugin(() => {
	const unregister = initializePlugin();
	
	return {
		title: 'Launch Options Shortcut',
		icon: <></>,
		onDismount: unregister,
	};
});
