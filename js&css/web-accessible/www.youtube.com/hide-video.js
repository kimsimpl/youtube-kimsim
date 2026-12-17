/*------------------------------------------------------------------------------
# HIDE VIDEO BUTTONS (NATIVE YOUTUBE "HIDE")
------------------------------------------------------------------------------*/

(function () {
	const HIDE_TEXTS = new Set([
		'hide',
		'ukryj',
		'ausblenden',
		'masquer',
		'ocultar',
		'nascondi',
		'verbergen',
		'dölj',
		'skjul',
		'piilota',
		'skrýt',
		'skryť',
		'elrejtés',
		'ascunde',
		'gizle',
		'скрыть',
		'сховати',
		'приховати',
		'非表示',
		'숨기기',
		'隐藏',
		'隱藏',
		'ซ่อน',
		'ẩn',
		'sembunyikan',
		'إخفاء',
		'הסתרה',
		'छुपाएं',
		'छिपाएं',
		'απόκρυψη'
	]);

	const HIDE_ICON_TYPES = new Set([
		'VISIBILITY_OFF',
		'HIDE',
		'EYE_OFF'
	]);

	const CARD_SELECTOR = [
		'yt-lockup-view-model',
		'ytd-rich-grid-media',
		'ytd-grid-video-renderer',
		'ytd-video-renderer',
		'ytd-compact-video-renderer'
	].join(', ');

	const MENU_CONTAINER_SELECTOR = [
		'.yt-lockup-metadata-view-model__menu-button',
		'.yt-lockup-metadata-view-model-wiz__menu-button',
		'.ytLockupMetadataViewModelMenuButton'
	].join(', ');

	const NATIVE_MENU_BTN_SELECTOR = [
		'yt-lockup-metadata-view-model button-view-model button',
		'yt-lockup-metadata-view-model button[aria-haspopup="menu"]',
		'.yt-lockup-metadata-view-model__menu-button button',
		'.yt-lockup-metadata-view-model-wiz__menu-button button',
		'.ytLockupMetadataViewModelMenuButton button',
		'ytd-menu-renderer yt-icon-button#button',
		'ytd-menu-renderer #button',
		'ytd-menu-renderer button'
	].join(', ');

	const PROGRESS_BAR_SELECTOR = [
		'ytd-thumbnail-overlay-resume-playback-renderer #progress',
		'ytw-thumbnail-overlay-resume-playback-renderer [class*="ThumbnailOverlayResumePlaybackProgress"]',
		'yt-thumbnail-overlay-progress-bar-view-model [class*="WatchedProgressBarSegment"]',
		'[class*="ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment"]',
		'[class*="YtThumbnailOverlayProgressBarHostWatchedProgressBarSegment"]'
	].join(', ');

	const WATCHED_STATUS_SELECTOR = 'ytd-thumbnail-overlay-watched-status-renderer, ytw-thumbnail-overlay-watched-status-renderer';
	const WATCHED_PROGRESS_STORAGE_KEY = 'it-auto-hide-watched';
	const MAX_TRACKED_VIDEOS = 500;

	let hideQueue = Promise.resolve();
	let listenersAttached = false;
	let pendingVisibilityScan = false;

	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function isFeatureEnabled() {
		return ImprovedTube.storage.hide_video_buttons !== false;
	}

	function getAutoHideThreshold() {
		const raw = ImprovedTube.storage.auto_hide_watched_percent;
		if (!raw || raw === 'disabled' || raw === 'false' || raw === false) {
			return null;
		}
		const num = Number(raw);
		if (!Number.isFinite(num) || num <= 0 || num > 100) {
			return null;
		}
		return num;
	}

	function isAutoHideEnabled() {
		return getAutoHideThreshold() !== null;
	}

	function isSubscriptionsFeed(card) {
		if (location.pathname.startsWith('/feed/subscriptions')) {
			return true;
		}
		return Boolean(card && card.closest('ytd-browse[page-subtype="subscriptions"]'));
	}

	function isVideoCard(card) {
		if (!card || !card.isConnected) {
			return false;
		}
		if (card.closest('ytd-rich-shelf-renderer, ytm-shorts-lockup-view-model, ytd-reel-item-renderer, ytd-backstage-post-thread-renderer')) {
			return false;
		}
		// Skip dismissed / notification replacements (e.g. "Video hidden")
		if (card.hasAttribute('is-dismissed') || card.closest('[is-dismissed]')) {
			return false;
		}
		return Boolean(card.querySelector('a[href*="/watch?v="], a[href*="/watch&v="], a[href*="/shorts/"]'));
	}

	function extractVideoIdFromHref(href) {
		if (!href || typeof href !== 'string') {
			return null;
		}
		const watchMatch = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
		if (watchMatch) {
			return watchMatch[1];
		}
		const shortsMatch = href.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
		if (shortsMatch) {
			return shortsMatch[1];
		}
		return null;
	}

	function getCardVideoId(card) {
		if (!card || !card.querySelector) {
			return null;
		}
		const link = card.querySelector('a[href*="/watch?v="], a[href*="/watch&v="], a[href*="/shorts/"]');
		if (!link) {
			return null;
		}
		const href = (typeof link.getAttribute === 'function' && link.getAttribute('href')) || link.href;
		return extractVideoIdFromHref(href);
	}

	function readWatchedProgressMap() {
		try {
			if (typeof localStorage === 'undefined' || !localStorage) {
				return {};
			}
			const raw = localStorage.getItem(WATCHED_PROGRESS_STORAGE_KEY);
			if (!raw) {
				return {};
			}
			const parsed = JSON.parse(raw);
			return parsed && typeof parsed === 'object' ? parsed : {};
		} catch (e) {
			return {};
		}
	}

	function writeWatchedProgress(videoId, percent) {
		if (!videoId) {
			return;
		}
		try {
			if (typeof localStorage === 'undefined' || !localStorage) {
				return;
			}
			const map = readWatchedProgressMap();
			const prev = map[videoId] && typeof map[videoId].p === 'number' ? map[videoId].p : 0;
			map[videoId] = {
				p: Math.max(prev, Math.min(100, percent)),
				t: Date.now()
			};
			const keys = Object.keys(map);
			if (keys.length > MAX_TRACKED_VIDEOS) {
				keys.sort((a, b) => ((map[a] && map[a].t) || 0) - ((map[b] && map[b].t) || 0));
				for (let i = 0; i < keys.length - MAX_TRACKED_VIDEOS; i++) {
					delete map[keys[i]];
				}
			}
			localStorage.setItem(WATCHED_PROGRESS_STORAGE_KEY, JSON.stringify(map));
		} catch (e) {
			// Ignore storage quota / privacy mode errors
		}
	}

	function getStoredWatchedPercent(videoId) {
		if (!videoId) {
			return 0;
		}
		const map = readWatchedProgressMap();
		const entry = map[videoId];
		if (entry && typeof entry.p === 'number' && Number.isFinite(entry.p)) {
			return Math.max(0, Math.min(100, entry.p));
		}
		return 0;
	}

	function parseWidthPercent(el) {
		if (!el) {
			return 0;
		}
		const rawWidth = el.style && el.style.width;
		if (typeof rawWidth === 'string') {
			const match = rawWidth.match(/([\d.]+)\s*%/);
			if (match) {
				const num = parseFloat(match[1]);
				if (Number.isFinite(num)) {
					return Math.max(0, Math.min(100, num));
				}
			}
		}
		const styleAttr = typeof el.getAttribute === 'function' && el.getAttribute('style');
		if (typeof styleAttr === 'string') {
			const match = styleAttr.match(/width\s*:\s*([\d.]+)\s*%/i);
			if (match) {
				const num = parseFloat(match[1]);
				if (Number.isFinite(num)) {
					return Math.max(0, Math.min(100, num));
				}
			}
		}
		return 0;
	}

	function getDataWatchedPercent(card) {
		const richItem = card.closest && card.closest('ytd-rich-item-renderer');
		const sources = [
			card.data,
			card.__data && card.__data.data,
			card.__data,
			richItem && richItem.data,
			richItem && richItem.__data && richItem.__data.data
		];

		let best = 0;
		for (let i = 0; i < sources.length; i++) {
			const data = sources[i];
			if (!data || typeof data !== 'object') {
				continue;
			}

			if (Array.isArray(data.thumbnailOverlays)) {
				for (let j = 0; j < data.thumbnailOverlays.length; j++) {
					const ov = data.thumbnailOverlays[j];
					if (!ov || typeof ov !== 'object') {
						continue;
					}
					if (ov.thumbnailOverlayWatchedStatusRenderer) {
						return 100;
					}
					const pct = ov.thumbnailOverlayResumePlaybackRenderer && ov.thumbnailOverlayResumePlaybackRenderer.percentDurationWatched;
					if (typeof pct === 'number' && Number.isFinite(pct)) {
						best = Math.max(best, pct);
					}
				}
			}

			const lockup = (data.content && data.content.lockupViewModel) || data.lockupViewModel || data;
			const overlays = lockup
				&& lockup.contentImage
				&& lockup.contentImage.thumbnailViewModel
				&& lockup.contentImage.thumbnailViewModel.overlays;
			if (Array.isArray(overlays)) {
				for (let j = 0; j < overlays.length; j++) {
					const ov = overlays[j];
					const pct = ov
						&& ov.thumbnailBottomOverlayViewModel
						&& ov.thumbnailBottomOverlayViewModel.progressBar
						&& ov.thumbnailBottomOverlayViewModel.progressBar.thumbnailOverlayProgressBarViewModel
						&& ov.thumbnailBottomOverlayViewModel.progressBar.thumbnailOverlayProgressBarViewModel.startPercent;
					if (typeof pct === 'number' && Number.isFinite(pct)) {
						best = Math.max(best, pct);
					}
				}
			}
		}

		return Math.max(0, Math.min(100, best));
	}

	function getCardWatchedPercent(card, videoId) {
		let best = getStoredWatchedPercent(videoId);

		if (card.querySelector && card.querySelector(WATCHED_STATUS_SELECTOR)) {
			return 100;
		}

		if (card.querySelectorAll) {
			const bars = card.querySelectorAll(PROGRESS_BAR_SELECTOR);
			for (let i = 0; i < bars.length; i++) {
				best = Math.max(best, parseWidthPercent(bars[i]));
			}
		}

		best = Math.max(best, getDataWatchedPercent(card));
		return best;
	}

	function getTextFromRunsOrSimple(obj) {
		if (!obj) {
			return '';
		}
		if (typeof obj === 'string') {
			return obj;
		}
		if (typeof obj.simpleText === 'string') {
			return obj.simpleText;
		}
		if (typeof obj.content === 'string') {
			return obj.content;
		}
		if (Array.isArray(obj.runs)) {
			return obj.runs.map((r) => r && r.text || '').join('');
		}
		return '';
	}

	function objectHasFeedbackEndpoint(obj, depth) {
		if (!obj || typeof obj !== 'object' || depth > 6) {
			return false;
		}
		if (obj.feedbackEndpoint) {
			return true;
		}
		for (const key of Object.keys(obj)) {
			const val = obj[key];
			if (val && typeof val === 'object') {
				if (Array.isArray(val)) {
					for (let i = 0; i < val.length; i++) {
						if (objectHasFeedbackEndpoint(val[i], depth + 1)) {
							return true;
						}
					}
				} else if (objectHasFeedbackEndpoint(val, depth + 1)) {
					return true;
				}
			}
		}
		return false;
	}

	function isHideMenuItemData(item) {
		if (!item || typeof item !== 'object') {
			return false;
		}

		const service = item.menuServiceItemRenderer || item;
		if (service) {
			const iconType = service.icon && service.icon.iconType;
			if (iconType && HIDE_ICON_TYPES.has(iconType)) {
				return true;
			}
			const serviceLabel = getTextFromRunsOrSimple(service.text).trim().toLowerCase();
			if (serviceLabel && HIDE_TEXTS.has(serviceLabel) && objectHasFeedbackEndpoint(service.serviceEndpoint || service, 0)) {
				return true;
			}
		}

		const listVm = item.listItemViewModel || item;
		if (listVm && typeof listVm === 'object') {
			const sources = listVm.leadingImage && listVm.leadingImage.sources;
			if (Array.isArray(sources)) {
				for (let i = 0; i < sources.length; i++) {
					const imageName = sources[i] && sources[i].clientResource && sources[i].clientResource.imageName;
					if (imageName && HIDE_ICON_TYPES.has(imageName)) {
						return true;
					}
				}
			}
			const vmLabel = getTextFromRunsOrSimple(listVm.title).trim().toLowerCase();
			if (vmLabel && HIDE_TEXTS.has(vmLabel) && objectHasFeedbackEndpoint(listVm.rendererContext || listVm, 0)) {
				return true;
			}
		}

		return false;
	}

	function extractInlineMenuItems(card) {
		const richItem = card.closest('ytd-rich-item-renderer');
		const sources = [
			card.data,
			card.__data && card.__data.data,
			card.__data,
			richItem && richItem.data,
			richItem && richItem.__data && richItem.__data.data
		];

		for (let i = 0; i < sources.length; i++) {
			const data = sources[i];
			if (!data || typeof data !== 'object') {
				continue;
			}

			const legacyItems = data.menu && data.menu.menuRenderer && data.menu.menuRenderer.items;
			if (Array.isArray(legacyItems) && legacyItems.length > 0) {
				return legacyItems;
			}

			const lockup = (data.content && data.content.lockupViewModel) || data.lockupViewModel || data;
			const listItems = lockup
				&& lockup.metadata
				&& lockup.metadata.lockupMetadataViewModel
				&& lockup.metadata.lockupMetadataViewModel.menuButton
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand.panelLoadingStrategy
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand.panelLoadingStrategy.inlineContent
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand.panelLoadingStrategy.inlineContent.sheetViewModel
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand.panelLoadingStrategy.inlineContent.sheetViewModel.content
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand.panelLoadingStrategy.inlineContent.sheetViewModel.content.listViewModel
				&& lockup.metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand.showSheetCommand.panelLoadingStrategy.inlineContent.sheetViewModel.content.listViewModel.listItems;

			if (Array.isArray(listItems) && listItems.length > 0) {
				return listItems;
			}
		}

		return null;
	}

	function cardHasNativeHide(card) {
		if (!isVideoCard(card)) {
			return false;
		}

		const items = extractInlineMenuItems(card);
		if (items) {
			return items.some(isHideMenuItemData);
		}

		// When YouTube lazy-loads or obscures internal menu data on lockups,
		// fall back to page context where native "Hide" is provided.
		return isSubscriptionsFeed(card);
	}

	function findMenuPlacement(card) {
		const lockupMeta = card.querySelector('yt-lockup-metadata-view-model');
		if (lockupMeta) {
			let container = lockupMeta.querySelector(MENU_CONTAINER_SELECTOR);
			if (!container) {
				const btn = lockupMeta.querySelector('button-view-model button, button[aria-haspopup="menu"]');
				container = btn && (btn.closest('button-view-model')?.parentElement || btn.parentElement);
			}
			if (container) {
				const nativeBtn = container.querySelector('button-view-model, button[aria-haspopup="menu"], button:not(.it-hide-video-button)');
				if (nativeBtn) {
					return { container, insertBeforeEl: nativeBtn };
				}
			}
		}

		const menuRenderer = card.querySelector('#details ytd-menu-renderer, #meta ytd-menu-renderer, ytd-menu-renderer');
		if (menuRenderer) {
			const nativeBtn = menuRenderer.querySelector('yt-icon-button#button, #button, button:not(.it-hide-video-button)');
			if (nativeBtn) {
				return { container: menuRenderer, insertBeforeEl: nativeBtn };
			}
		}

		return null;
	}

	function findNativeMenuTrigger(card) {
		const buttons = card.querySelectorAll(NATIVE_MENU_BTN_SELECTOR);
		for (let i = 0; i < buttons.length; i++) {
			const btn = buttons[i];
			if (btn.classList.contains('it-hide-video-button')) {
				continue;
			}
			if (btn.tagName === 'YT-ICON-BUTTON') {
				return btn.querySelector('button') || btn;
			}
			return btn;
		}
		return null;
	}

	function getVisibleDropdowns() {
		const dropdowns = Array.from(document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown, tp-yt-iron-dropdown'));
		return dropdowns.filter((dropdown) => {
			if (!dropdown.isConnected) {
				return false;
			}
			if (dropdown.getAttribute('aria-hidden') === 'true') {
				return false;
			}
			if (dropdown.style.display === 'none') {
				return false;
			}
			if (typeof getComputedStyle === 'function') {
				return getComputedStyle(dropdown).display !== 'none';
			}
			return true;
		});
	}

	function isOpenHideMenuItem(el) {
		if (!el || !el.isConnected) {
			return false;
		}

		const dataCandidates = [
			el.data,
			el.__data && el.__data.data,
			el.__data,
			el.componentProps
		];
		for (let i = 0; i < dataCandidates.length; i++) {
			if (isHideMenuItemData(dataCandidates[i])) {
				return true;
			}
		}

		const labelEl = el.querySelector('.yt-list-item-view-model__title, .yt-list-item-view-model-wiz__title, .ytListItemViewModelTitle, yt-formatted-string, [role="text"]');
		const text = (labelEl ? labelEl.textContent : el.textContent || '').trim().toLowerCase();
		return Boolean(text && HIDE_TEXTS.has(text));
	}

	function findOpenHideMenuItem() {
		const dropdowns = getVisibleDropdowns();
		for (let i = 0; i < dropdowns.length; i++) {
			const items = dropdowns[i].querySelectorAll('ytd-menu-service-item-renderer, yt-list-item-view-model, tp-yt-paper-item, [role="menuitem"]');
			for (let j = 0; j < items.length; j++) {
				if (isOpenHideMenuItem(items[j])) {
					return items[j];
				}
			}
		}
		return null;
	}

	async function closeOpenDropdowns() {
		if (getVisibleDropdowns().length === 0) {
			return;
		}
		if (typeof document.dispatchEvent === 'function' && typeof KeyboardEvent === 'function') {
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
		}
		await sleep(30);
		if (getVisibleDropdowns().length > 0 && document.body && typeof document.body.click === 'function') {
			document.body.click();
			await sleep(30);
		}
	}

	function getDismissContainer(card) {
		if (!card) {
			return null;
		}
		return (card.closest && card.closest('ytd-rich-item-renderer')) || card;
	}

	function isContainerDismissed(container) {
		if (!container) {
			return false;
		}
		if (container.hasAttribute && container.hasAttribute('is-dismissed')) {
			return true;
		}
		if (container.querySelector) {
			if (container.querySelector('[is-dismissed], ytd-notification-multi-action-renderer, yt-notification-multi-action-renderer')) {
				return true;
			}
			const dismissedEl = container.querySelector('#dismissed');
			if (dismissedEl && (!dismissedEl.hasAttribute || !dismissedEl.hasAttribute('hidden'))) {
				return true;
			}
		}
		return false;
	}

	async function triggerNativeHide(card, button) {
		const menuTrigger = findNativeMenuTrigger(card);
		if (!menuTrigger) {
			return false;
		}

		const dismissContainer = getDismissContainer(card);
		const videoId = getCardVideoId(card);

		if (button) {
			button.dataset = button.dataset || {};
			button.dataset.state = 'loading';
			button.disabled = true;
		}

		if (dismissContainer) {
			dismissContainer.classList.add('it-hide-video-dismissing');
		}

		try {
			await closeOpenDropdowns();

			document.documentElement.classList.add('it-hiding-menu-popup');
			menuTrigger.click();

			let item = null;
			const deadline = Date.now() + 1500;
			while (Date.now() < deadline) {
				item = findOpenHideMenuItem();
				if (item) {
					break;
				}
				await sleep(25);
			}

			if (!item) {
				await closeOpenDropdowns();
				return false;
			}

			const clickable = item.querySelector('button, a, tp-yt-paper-item') || item;
			clickable.click();
			await sleep(50);

			if (dismissContainer) {
				dismissContainer.classList.add('it-hide-video-dismissed');
				if (videoId) {
					dismissContainer.dataset = dismissContainer.dataset || {};
					dismissContainer.dataset.itHiddenVideoId = videoId;
				}
			}
			return true;
		} finally {
			document.documentElement.classList.remove('it-hiding-menu-popup');
			if (dismissContainer) {
				dismissContainer.classList.remove('it-hide-video-dismissing');
			}
			if (button && button.isConnected) {
				button.disabled = false;
				if (button.dataset) {
					delete button.dataset.state;
				}
			}
		}
	}

	function queueHideCard(card, button) {
		hideQueue = hideQueue
			.then(() => triggerNativeHide(card, button))
			.catch((err) => {
				console.warn('[ImprovedTube] Hide video failed:', err);
				return false;
			});
		return hideQueue;
	}

	function createHideButton(card) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'it-hide-video-button';
		button.title = 'Hide';
		button.setAttribute('aria-label', 'Hide');

		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-width', '2');
		svg.setAttribute('stroke-linecap', 'round');

		const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
		circle.setAttribute('cx', '12');
		circle.setAttribute('cy', '12');
		circle.setAttribute('r', '9');

		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		path.setAttribute('d', 'M5.64 5.64l12.72 12.72');

		svg.appendChild(circle);
		svg.appendChild(path);
		button.appendChild(svg);

		button.addEventListener('click', function (event) {
			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();

			queueHideCard(card, button);
		});

		return button;
	}

	function removeButtonFromCard(card) {
		const existing = card.querySelectorAll('.it-hide-video-button');
		for (let i = 0; i < existing.length; i++) {
			const parent = existing[i].parentElement;
			existing[i].remove();
			if (parent && parent.classList.contains('it-hide-video-menu-container') && !parent.querySelector('.it-hide-video-button')) {
				parent.classList.remove('it-hide-video-menu-container');
			}
		}
	}

	function handleMediaProgressEvent(event) {
		const threshold = getAutoHideThreshold();
		if (threshold === null) {
			return;
		}
		const video = event && event.target;
		if (!video || video.tagName !== 'VIDEO') {
			return;
		}
		if (video.closest && video.closest('ytd-video-preview, #inline-preview-player')) {
			return;
		}

		const pathname = (typeof location !== 'undefined' && location.pathname) || '';
		let videoId = null;

		if (pathname.startsWith('/shorts/')) {
			const shortsContainer = video.closest && video.closest('ytd-reel-video-renderer[is-active], ytd-shorts');
			if (!shortsContainer) {
				return;
			}
			videoId = extractVideoIdFromHref(pathname + (location.search || ''));
		} else {
			const player = video.closest && video.closest('#movie_player');
			if (!player) {
				return;
			}
			if (player.classList && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting'))) {
				return;
			}
			const videoData = typeof player.getVideoData === 'function' ? player.getVideoData() : null;
			if (videoData && videoData.isLive) {
				return;
			}
			if (pathname === '/watch') {
				const urlId = new URLSearchParams(location.search || '').get('v');
				if (videoData && videoData.video_id && urlId && videoData.video_id !== urlId) {
					return;
				}
				videoId = urlId || (videoData && videoData.video_id) || null;
			} else if (player.closest && player.closest('ytd-miniplayer, ytd-watch-flexy')) {
				videoId = (videoData && videoData.video_id) || null;
			}
		}

		if (!videoId) {
			return;
		}

		let percent = 0;
		if (event.type === 'ended') {
			percent = 100;
		} else {
			const duration = Number(video.duration);
			const currentTime = Number(video.currentTime);
			if (!Number.isFinite(duration) || duration < 1 || !Number.isFinite(currentTime) || currentTime < 0) {
				return;
			}
			percent = Math.min(100, (currentTime / duration) * 100);
		}

		const prevStored = getStoredWatchedPercent(videoId);
		const crossedThreshold = percent >= threshold && prevStored < threshold;
		const rounded = Math.round(percent * 10) / 10;

		if (crossedThreshold || rounded - prevStored >= 5 || (percent === 100 && prevStored < 100)) {
			writeWatchedProgress(videoId, Math.max(prevStored, rounded));
			if (crossedThreshold && typeof document !== 'undefined' && !document.hidden) {
				ImprovedTube.hideVideoScan(document);
			}
		}
	}

	function handleStorageEvent(event) {
		if (!event || event.key !== WATCHED_PROGRESS_STORAGE_KEY) {
			return;
		}
		if (!isAutoHideEnabled()) {
			return;
		}
		if (typeof document !== 'undefined' && document.hidden) {
			pendingVisibilityScan = true;
			return;
		}
		ImprovedTube.hideVideoScan(document);
	}

	function handleVisibilityChange() {
		if (typeof document === 'undefined' || document.hidden) {
			return;
		}
		if (pendingVisibilityScan || isAutoHideEnabled()) {
			pendingVisibilityScan = false;
			ImprovedTube.hideVideoScan(document);
		}
	}

	function ensureWatchProgressListeners() {
		if (listenersAttached) {
			return;
		}
		listenersAttached = true;

		if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
			document.addEventListener('timeupdate', handleMediaProgressEvent, true);
			document.addEventListener('ended', handleMediaProgressEvent, true);
			document.addEventListener('visibilitychange', handleVisibilityChange);
		}
		if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
			window.addEventListener('storage', handleStorageEvent);
		}
	}

	ImprovedTube.hideVideoProcessCard = function (node) {
		if (!node || !(node instanceof Element)) {
			return;
		}

		const card = node.matches && node.matches(CARD_SELECTOR) ? node : (node.closest ? node.closest(CARD_SELECTOR) : null);
		if (!card) {
			return;
		}

		const dismissContainer = getDismissContainer(card);
		if (dismissContainer && dismissContainer.classList.contains('it-hide-video-dismissed')) {
			const currentVideoId = getCardVideoId(card);
			const hiddenVideoId = dismissContainer.dataset && dismissContainer.dataset.itHiddenVideoId;
			if (!isContainerDismissed(dismissContainer) && hiddenVideoId && currentVideoId && currentVideoId !== hiddenVideoId) {
				dismissContainer.classList.remove('it-hide-video-dismissed');
				delete dismissContainer.dataset.itHiddenVideoId;
				if (card.dataset) {
					delete card.dataset.itAutoHideAttempted;
				}
			} else {
				return;
			}
		}

		if (!cardHasNativeHide(card)) {
			removeButtonFromCard(card);
			return;
		}

		let button = null;
		if (isFeatureEnabled()) {
			const placement = findMenuPlacement(card);
			if (placement) {
				button = placement.container.querySelector('.it-hide-video-button');
				if (!button) {
					placement.container.classList.add('it-hide-video-menu-container');
					button = createHideButton(card);
					placement.container.insertBefore(button, placement.insertBeforeEl);
				}
			}
		} else {
			removeButtonFromCard(card);
		}

		const threshold = getAutoHideThreshold();
		if (threshold !== null) {
			const videoId = getCardVideoId(card);
			const attemptKey = videoId || 'card';
			const alreadyAttempted = card.dataset && card.dataset.itAutoHideAttempted === attemptKey;
			if (!alreadyAttempted) {
				const watchedPercent = getCardWatchedPercent(card, videoId);
				if (watchedPercent >= threshold) {
					card.dataset = card.dataset || {};
					card.dataset.itAutoHideAttempted = attemptKey;
					queueHideCard(card, button);
				}
			}
		}
	};

	ImprovedTube.hideVideoScan = function (root) {
		const buttonsEnabled = isFeatureEnabled();
		const autoHideEnabled = isAutoHideEnabled();

		if (!buttonsEnabled) {
			ImprovedTube.hideVideoCleanup();
			if (!autoHideEnabled) {
				return;
			}
		}

		const scope = root && root.querySelectorAll ? root : document;
		if (scope !== document && scope.matches && scope.matches(CARD_SELECTOR)) {
			ImprovedTube.hideVideoProcessCard(scope);
		}
		const cards = scope.querySelectorAll ? scope.querySelectorAll(CARD_SELECTOR) : [];
		for (let i = 0; i < cards.length; i++) {
			ImprovedTube.hideVideoProcessCard(cards[i]);
		}
	};

	ImprovedTube.hideVideoCleanup = function () {
		const buttons = document.querySelectorAll('.it-hide-video-button');
		for (let i = 0; i < buttons.length; i++) {
			buttons[i].remove();
		}
		const containers = document.querySelectorAll('.it-hide-video-menu-container');
		for (let i = 0; i < containers.length; i++) {
			containers[i].classList.remove('it-hide-video-menu-container');
		}
	};

	ImprovedTube.hideVideoInit = function () {
		ensureWatchProgressListeners();
		if (!isFeatureEnabled() && !isAutoHideEnabled()) {
			ImprovedTube.hideVideoCleanup();
			return;
		}
		ImprovedTube.hideVideoScan(document);
	};
})();
