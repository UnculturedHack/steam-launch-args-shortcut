import { definePlugin, playSectionClasses, TextField } from 'millennium';
import { log, renderComponent, waitForAllElements } from './utils';
import { onPopupCreate, onLocationChange, PopupType } from 'steambrew-utils/watchers';

const PARENT_STATS_SECTION_SELECTOR = `.${playSectionClasses.GameStatsSection}`;
const PLAY_TIME_SELECTOR = `.${playSectionClasses.GameStat}.${playSectionClasses.Playtime}`;

async function patch(window: Window, appId: number) {
	const details = globalThis.window.appDetailsStore.GetAppDetails(appId);
	if(!details) {
		log(`App details not found for appId: ${appId}. Skipping rendering.`);
		return;
	}
	await renderLaunchOptionsShortcut(window, appId);
}

async function findVisibleStatsTarget(window: Window): Promise<{ parent: Element, anchor: Element | undefined } | undefined> {
    const candidates: Array<{
        parent: Element;
        anchor: Element | undefined;
        top: number;
    }> = [];

	const statsSectionElems = await waitForAllElements(window.document.documentElement, PARENT_STATS_SECTION_SELECTOR);
	if (!statsSectionElems)
	{
		return undefined;
	}
	
	statsSectionElems.forEach((elem) => {
		let tempAnchor = elem.querySelector(PLAY_TIME_SELECTOR) ?? undefined;
		candidates.push({
			parent: elem,
			anchor: tempAnchor,
			top: elem.getBoundingClientRect().top
		});
	});

    if (candidates.length > 0) {
        const target = candidates.reduce((lowest, candidate) => candidate.top > lowest.top ? candidate : lowest);
        return { parent: target.parent,  anchor: target.anchor };
    }

	return undefined;
}

function getLocalizedLaunchOptionsText(): string {
	const localizationManager = globalThis.window.LocalizationManager as Window["LocalizationManager"] & {
		LocalizeString(token: string): string;
	};

	const launchOptionsPropToken = "AppProperties_LaunchOptionsSection";
	const localizedLabelText = localizationManager.LocalizeString(`#${launchOptionsPropToken}`);

	return localizedLabelText && localizedLabelText !== `#${launchOptionsPropToken}` ? 
		localizedLabelText : localizationManager.m_mapTokens.get(launchOptionsPropToken) ??
		localizationManager.m_mapFallbackTokens.get(launchOptionsPropToken) ?? 
		"LAUNCH OPTIONS";
}

async function renderLaunchOptionsShortcut(window: Window, appId: number) {
	const appDetails = globalThis.window.appDetailsStore.GetAppDetails(appId);
	let strOptions = appDetails ? appDetails.strLaunchOptions : "";
	const PlayBar = playSectionClasses;
	
	const inputSelector = `#launch-options-input-${appId}`;
	const shortcut = (
		<div className={PlayBar.GameStatRight}>
			<div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "4px" }}>
				<div 
					className={PlayBar.PlayBarLabel}
					style={{ cursor: "pointer" }}
					onClick={() => {
						globalThis.window.SteamClient.Apps.OpenAppSettingsDialog(appId, "general");
					}}
					ref={(labelElement) => {
						if (!labelElement) {
							return;
						}

						const field = labelElement.parentElement?.querySelector<HTMLElement>(
							inputSelector,
						);

						if (field) {
							field.style.width = `${labelElement.getBoundingClientRect().width}px`;
						};
					}}
				>
					{getLocalizedLaunchOptionsText()}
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

	const target = await findVisibleStatsTarget(window);
	if (!target) {
		log("No visible stats section was found. Skipping rendering.");
		return;
	}

	const { parent, anchor } = target;

	if (parent.querySelector(inputSelector)) {
		log("Launch options input already exists. Skipping rendering.");
		return;
	}

	renderComponent(parent, shortcut, anchor, `${PlayBar.GameStat} ${PlayBar.LastPlayed} Panel`);
}

function initializePlugin(): () => void {
	let unregisterLocChange: (() => void) | undefined;
	const { Unregister: unregisterCreate } = onPopupCreate((popup, type) => {
		const pw = popup?.window ?? undefined;
		if (!pw) {
			log("The popup window was not available.");
			return;
		}

		if (type !== PopupType.Desktop && type !== PopupType.Gamepad) {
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
				if (Number.isNaN(appId)) {
					return;
				}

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
			}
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
