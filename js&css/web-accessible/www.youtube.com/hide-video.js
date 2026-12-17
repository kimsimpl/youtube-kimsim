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

	let hideQueue = Promise.resolve();

	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function isFeatureEnabled() {
		return ImprovedTube.storage.hide_video_buttons !== false;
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
			return getComputedStyle(dropdown).display !== 'none';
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
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
		await sleep(30);
		if (getVisibleDropdowns().length > 0 && document.body) {
			document.body.click();
			await sleep(30);
		}
	}

	async function triggerNativeHide(card, button) {
		const menuTrigger = findNativeMenuTrigger(card);
		if (!menuTrigger) {
			return false;
		}

		button.dataset.state = 'loading';
		button.disabled = true;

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
			return true;
		} finally {
			document.documentElement.classList.remove('it-hiding-menu-popup');
			if (button.isConnected) {
				button.disabled = false;
				delete button.dataset.state;
			}
		}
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

			hideQueue = hideQueue
				.then(() => triggerNativeHide(card, button))
				.catch((err) => {
					console.warn('[ImprovedTube] Hide video failed:', err);
				});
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

	ImprovedTube.hideVideoProcessCard = function (node) {
		if (!node || !(node instanceof Element)) {
			return;
		}

		const card = node.matches && node.matches(CARD_SELECTOR) ? node : (node.closest ? node.closest(CARD_SELECTOR) : null);
		if (!card) {
			return;
		}

		if (!isFeatureEnabled() || !cardHasNativeHide(card)) {
			removeButtonFromCard(card);
			return;
		}

		const placement = findMenuPlacement(card);
		if (!placement) {
			return;
		}

		const existing = placement.container.querySelector('.it-hide-video-button');
		if (existing) {
			return;
		}

		placement.container.classList.add('it-hide-video-menu-container');
		const button = createHideButton(card);
		placement.container.insertBefore(button, placement.insertBeforeEl);
	};

	ImprovedTube.hideVideoScan = function (root) {
		if (!isFeatureEnabled()) {
			ImprovedTube.hideVideoCleanup();
			return;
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
		if (!isFeatureEnabled()) {
			ImprovedTube.hideVideoCleanup();
			return;
		}
		ImprovedTube.hideVideoScan(document);
	};
})();
