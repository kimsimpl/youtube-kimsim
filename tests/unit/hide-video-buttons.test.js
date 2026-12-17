const fs = require('fs');
const path = require('path');
const vm = require('vm');

describe('Hide video button next to title', () => {
	const rootDir = path.join(__dirname, '../..');
	let hideVideoJs;
	let generalCss;
	let generalSkeleton;
	let enMessages;
	let plMessages;

	beforeAll(() => {
		hideVideoJs = fs.readFileSync(
			path.join(rootDir, 'js&css/web-accessible/www.youtube.com/hide-video.js'),
			'utf8'
		);
		generalCss = fs.readFileSync(
			path.join(rootDir, 'js&css/extension/www.youtube.com/general/general.css'),
			'utf8'
		);
		generalSkeleton = fs.readFileSync(
			path.join(rootDir, 'menu/skeleton-parts/general.js'),
			'utf8'
		);
		enMessages = require('../../_locales/en/messages.json');
		plMessages = require('../../_locales/pl/messages.json');
	});

	test('registers option in General menu enabled by default with en/pl translations', () => {
		const section = {};
		vm.runInNewContext(generalSkeleton, {
			extension: { skeleton: { main: { layers: { section } } } }
		});
		const setting = section.general.on.click.section_3.hide_video_buttons;
		expect(setting).toBeDefined();
		expect(setting.component).toBe('switch');
		expect(setting.value).toBe(true);
		expect(enMessages[setting.text].message).toBeTruthy();
		expect(plMessages[setting.text].message).toBeTruthy();
	});

	test('registers hide-video.js in manifests and pageWorldFiles', () => {
		const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
		const manifest2 = JSON.parse(fs.readFileSync(path.join(rootDir, 'build/manifest2.json'), 'utf8'));
		const manifest3Ff = JSON.parse(fs.readFileSync(path.join(rootDir, 'build/manifest3Firefox.json'), 'utf8'));
		const extInit = fs.readFileSync(path.join(rootDir, 'js&css/extension/init.js'), 'utf8');

		expect(manifest.web_accessible_resources[0].resources).toContain('js&css/web-accessible/www.youtube.com/hide-video.js');
		expect(manifest2.web_accessible_resources).toContain('js&css/web-accessible/www.youtube.com/hide-video.js');
		expect(manifest3Ff.web_accessible_resources[0].resources).toContain('js&css/web-accessible/www.youtube.com/hide-video.js');
		expect(extInit).toContain('/js&css/web-accessible/www.youtube.com/hide-video.js');
	});

	test('wires initialization, mutation handling, and live storage updates', () => {
		const coreJs = fs.readFileSync(path.join(rootDir, 'js&css/web-accessible/core.js'), 'utf8');
		const functionsJs = fs.readFileSync(path.join(rootDir, 'js&css/web-accessible/functions.js'), 'utf8');
		const webInitJs = fs.readFileSync(path.join(rootDir, 'js&css/web-accessible/init.js'), 'utf8');

		expect(coreJs).toContain('ImprovedTube.hideVideoInit');
		expect(coreJs).toContain("case 'hideVideoButtons':");
		expect(coreJs).toContain("case 'autoHideWatchedPercent':");
		expect(functionsJs).toContain('this.hideVideoProcessCard?.(node)');
		expect(functionsJs).toContain('YTD-THUMBNAIL-OVERLAY-RESUME-PLAYBACK-RENDERER');
		expect(webInitJs).toContain('ImprovedTube.hideVideoInit');
	});

	test('registers auto_hide_watched_percent option in General menu with en/pl translations', () => {
		const section = {};
		vm.runInNewContext(generalSkeleton, {
			extension: { skeleton: { main: { layers: { section } } } }
		});
		const setting = section.general.on.click.section_3.auto_hide_watched_percent;
		expect(setting).toBeDefined();
		expect(setting.component).toBe('select');
		expect(setting.value).toBe('disabled');
		expect(setting.options.some((o) => o.value === '90' && o.text === '90%')).toBe(true);
		expect(enMessages[setting.text].message).toBeTruthy();
		expect(plMessages[setting.text].message).toBeTruthy();
	});

	test('includes styling for button placement, text clearance, popup suppression, and dismissed cards', () => {
		expect(generalCss).toContain('.it-hide-video-menu-container');
		expect(generalCss).toContain('.it-hide-video-button');
		expect(generalCss).toContain('html.it-hiding-menu-popup ytd-popup-container tp-yt-iron-dropdown');
		expect(generalCss).toContain('.it-hide-video-dismissed');
		expect(generalCss).toContain('.it-hide-video-dismissing');
	});

	test('attaches button only to eligible video cards and cleans up when disabled', () => {
		function createFakeEl(tagName, props = {}) {
			const el = {
				tagName: tagName.toUpperCase(),
				children: [],
				attributes: {},
				style: {},
				isConnected: true,
				parentElement: null,
				classList: {
					_set: new Set(),
					add(cls) { this._set.add(cls); },
					remove(cls) { this._set.delete(cls); },
					contains(cls) { return this._set.has(cls); }
				},
				setAttribute(k, v) { this.attributes[k] = String(v); },
				getAttribute(k) { return this.attributes[k] ?? null; },
				hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
				appendChild(child) {
					child.parentElement = this;
					this.children.push(child);
					return child;
				},
				insertBefore(newNode, refNode) {
					newNode.parentElement = this;
					const idx = this.children.indexOf(refNode);
					if (idx === -1) {
						this.children.push(newNode);
					} else {
						this.children.splice(idx, 0, newNode);
					}
					return newNode;
				},
				remove() {
					if (this.parentElement) {
						const idx = this.parentElement.children.indexOf(this);
						if (idx !== -1) {
							this.parentElement.children.splice(idx, 1);
						}
						this.parentElement = null;
					}
				},
				addEventListener() {},
				matches(sel) {
					return sel.split(',').some((s) => s.trim().toLowerCase() === this.tagName.toLowerCase());
				},
				closest(sel) {
					let cur = this;
					while (cur) {
						if (cur.matches && cur.matches(sel)) {
							return cur;
						}
						cur = cur.parentElement;
					}
					return null;
				},
				querySelector(sel) {
					return this.querySelectorAll(sel)[0] || null;
				},
				querySelectorAll(sel) {
					const selectors = sel.split(',').map((s) => s.trim());
					const results = [];
					const matchOne = (node, s) => {
						if (s.startsWith('.')) {
							return node.classList.contains(s.slice(1).split(':')[0]);
						}
						if (s.includes('a[href*="/watch?v="]')) {
							return node.tagName === 'A' && typeof node.href === 'string' && node.href.includes('/watch?v=');
						}
						if (s === 'button-view-model') {
							return node.tagName === 'BUTTON-VIEW-MODEL';
						}
						if (s.includes('yt-lockup-metadata-view-model')) {
							return node.tagName === 'YT-LOCKUP-METADATA-VIEW-MODEL';
						}
						return node.tagName.toLowerCase() === s.toLowerCase();
					};
					const walk = (node) => {
						for (const child of node.children) {
							if (selectors.some((s) => matchOne(child, s))) {
								results.push(child);
							}
							walk(child);
						}
					};
					walk(this);
					return results;
				},
				...props
			};
			Object.defineProperty(el, 'className', {
				get() { return Array.from(this.classList._set).join(' '); },
				set(val) {
					this.classList._set = new Set(String(val).split(/\s+/).filter(Boolean));
				}
			});
			return el;
		}

		class FakeElement {}
		const docRoot = createFakeEl('HTML');
		const subCard = createFakeEl('YT-LOCKUP-VIEW-MODEL', {
			data: {
				metadata: {
					lockupMetadataViewModel: {
						menuButton: {
							buttonViewModel: {
								onTap: {
									innertubeCommand: {
										showSheetCommand: {
											panelLoadingStrategy: {
												inlineContent: {
													sheetViewModel: {
														content: {
															listViewModel: {
																listItems: [{
																	listItemViewModel: {
																		title: { content: 'Hide' },
																		leadingImage: { sources: [{ clientResource: { imageName: 'VISIBILITY_OFF' } }] }
																	}
																}]
															}
														}
													}
												}
											}
										}
									}
								}
							}
						}
					}
				}
			}
		});
		const subLink = createFakeEl('A', { href: 'https://www.youtube.com/watch?v=abc12345678' });
		const subMeta = createFakeEl('YT-LOCKUP-METADATA-VIEW-MODEL');
		const subMenuContainer = createFakeEl('DIV');
		subMenuContainer.classList.add('ytLockupMetadataViewModelMenuButton');
		const subNativeBtnWrap = createFakeEl('BUTTON-VIEW-MODEL');
		subNativeBtnWrap.appendChild(createFakeEl('BUTTON'));
		subMenuContainer.appendChild(subNativeBtnWrap);
		subMeta.appendChild(subMenuContainer);
		subCard.appendChild(subLink);
		subCard.appendChild(subMeta);

		const homeCard = createFakeEl('YT-LOCKUP-VIEW-MODEL', {
			data: {
				metadata: {
					lockupMetadataViewModel: {
						menuButton: {
							buttonViewModel: {
								onTap: {
									innertubeCommand: {
										showSheetCommand: {
											panelLoadingStrategy: {
												inlineContent: {
													sheetViewModel: {
														content: {
															listViewModel: {
																listItems: [{
																	listItemViewModel: {
																		title: { content: 'Not interested' },
																		leadingImage: { sources: [{ clientResource: { imageName: 'NOT_INTERESTED' } }] }
																	}
																}]
															}
														}
													}
												}
											}
										}
									}
								}
							}
						}
					}
				}
			}
		});
		const homeLink = createFakeEl('A', { href: 'https://www.youtube.com/watch?v=xyz98765432' });
		const homeMeta = createFakeEl('YT-LOCKUP-METADATA-VIEW-MODEL');
		const homeMenuContainer = createFakeEl('DIV');
		homeMenuContainer.classList.add('ytLockupMetadataViewModelMenuButton');
		const homeNativeBtnWrap = createFakeEl('BUTTON-VIEW-MODEL');
		homeNativeBtnWrap.appendChild(createFakeEl('BUTTON'));
		homeMenuContainer.appendChild(homeNativeBtnWrap);
		homeMeta.appendChild(homeMenuContainer);
		homeCard.appendChild(homeLink);
		homeCard.appendChild(homeMeta);

		docRoot.appendChild(subCard);
		docRoot.appendChild(homeCard);

		subCard.matches = FakeElement.prototype.matches = subCard.matches;
		Object.setPrototypeOf(subCard, FakeElement.prototype);
		Object.setPrototypeOf(homeCard, FakeElement.prototype);

		const sandbox = {
			ImprovedTube: { storage: {} },
			Element: FakeElement,
			location: { pathname: '/feed/subscriptions' },
			document: {
				documentElement: docRoot,
				createElement: (tag) => createFakeEl(tag),
				createElementNS: (_ns, tag) => createFakeEl(tag),
				querySelectorAll: (sel) => docRoot.querySelectorAll(sel)
			},
			setTimeout,
			console
		};

		vm.runInNewContext(hideVideoJs, sandbox);
		sandbox.ImprovedTube.hideVideoInit();

		expect(subMenuContainer.children[0].classList.contains('it-hide-video-button')).toBe(true);
		expect(subMenuContainer.children[1]).toBe(subNativeBtnWrap);
		expect(subMenuContainer.classList.contains('it-hide-video-menu-container')).toBe(true);

		expect(homeMenuContainer.children.length).toBe(1);
		expect(homeMenuContainer.querySelector('.it-hide-video-button')).toBeNull();

		sandbox.ImprovedTube.storage.hide_video_buttons = false;
		sandbox.ImprovedTube.hideVideoInit();
		expect(subMenuContainer.querySelector('.it-hide-video-button')).toBeNull();
		expect(subMenuContainer.classList.contains('it-hide-video-menu-container')).toBe(false);
	});

	test('hides dismissed feed placeholder after clicking Hide and auto-hides watched videos at threshold', async () => {
		function createFakeEl(tagName, props = {}) {
			const listeners = {};
			const el = {
				tagName: tagName.toUpperCase(),
				children: [],
				attributes: {},
				style: {},
				dataset: {},
				isConnected: true,
				parentElement: null,
				classList: {
					_set: new Set(),
					add(cls) { this._set.add(cls); },
					remove(cls) { this._set.delete(cls); },
					contains(cls) { return this._set.has(cls); }
				},
				setAttribute(k, v) { this.attributes[k] = String(v); },
				getAttribute(k) { return this.attributes[k] ?? null; },
				hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
				appendChild(child) {
					child.parentElement = this;
					this.children.push(child);
					return child;
				},
				insertBefore(newNode, refNode) {
					newNode.parentElement = this;
					const idx = this.children.indexOf(refNode);
					if (idx === -1) {
						this.children.push(newNode);
					} else {
						this.children.splice(idx, 0, newNode);
					}
					return newNode;
				},
				remove() {
					if (this.parentElement) {
						const idx = this.parentElement.children.indexOf(this);
						if (idx !== -1) {
							this.parentElement.children.splice(idx, 1);
						}
						this.parentElement = null;
					}
				},
				addEventListener(type, fn) {
					listeners[type] = listeners[type] || [];
					listeners[type].push(fn);
				},
				dispatchEvent(evt) {
					const list = listeners[evt.type] || [];
					list.forEach((fn) => fn.call(this, evt));
				},
				click() {
					this.dispatchEvent({
						type: 'click',
						preventDefault() {},
						stopPropagation() {},
						stopImmediatePropagation() {}
					});
				},
				matches(sel) {
					return sel.split(',').some((raw) => {
						const s = raw.trim();
						if (s.startsWith('#')) {
							return this.id === s.slice(1);
						}
						if (s.startsWith('.')) {
							return this.classList.contains(s.slice(1).split(':')[0]);
						}
						return s.toLowerCase() === this.tagName.toLowerCase();
					});
				},
				closest(sel) {
					let cur = this;
					while (cur) {
						if (cur.matches && cur.matches(sel)) {
							return cur;
						}
						cur = cur.parentElement;
					}
					return null;
				},
				querySelector(sel) {
					return this.querySelectorAll(sel)[0] || null;
				},
				querySelectorAll(sel) {
					const selectors = sel.split(',').map((s) => s.trim());
					const results = [];
					const matchOne = (node, s) => {
						if (s === 'ytd-popup-container tp-yt-iron-dropdown') {
							return node.tagName === 'TP-YT-IRON-DROPDOWN';
						}
						if (s.includes('#progress')) {
							return node.id === 'progress';
						}
						if (s.includes('WatchedProgressBarSegment')) {
							return Array.from(node.classList._set).some((c) => c.includes('WatchedProgressBarSegment'));
						}
						if (s.startsWith('.')) {
							return node.classList.contains(s.slice(1).split(':')[0]);
						}
						if (s.includes('a[href*="/watch?v="]')) {
							return node.tagName === 'A' && typeof node.href === 'string' && node.href.includes('/watch?v=');
						}
						if (s.includes('button[aria-haspopup="menu"]')) {
							return node.tagName === 'BUTTON' && node.getAttribute('aria-haspopup') === 'menu';
						}
						if (s.includes('button:not(.it-hide-video-button)')) {
							return node.tagName === 'BUTTON' && !node.classList.contains('it-hide-video-button');
						}
						if (s.includes('button')) {
							return node.tagName === 'BUTTON';
						}
						if (s === 'yt-lockup-metadata-view-model') {
							return node.tagName === 'YT-LOCKUP-METADATA-VIEW-MODEL';
						}
						return node.tagName.toLowerCase() === s.toLowerCase();
					};
					const walk = (node) => {
						for (const child of node.children) {
							if (selectors.some((s) => matchOne(child, s))) {
								results.push(child);
							}
							walk(child);
						}
					};
					walk(this);
					return results;
				},
				...props
			};
			Object.defineProperty(el, 'className', {
				get() { return Array.from(this.classList._set).join(' '); },
				set(val) {
					this.classList._set = new Set(String(val).split(/\s+/).filter(Boolean));
				}
			});
			return el;
		}

		class FakeElement {}
		const docRoot = createFakeEl('HTML');
		const popupContainer = createFakeEl('YTD-POPUP-CONTAINER');
		const dropdown = createFakeEl('TP-YT-IRON-DROPDOWN');
		dropdown.style.display = 'none';
		const hideMenuItem = createFakeEl('YT-LIST-ITEM-VIEW-MODEL', {
			data: {
				listItemViewModel: {
					title: { content: 'Hide' },
					leadingImage: { sources: [{ clientResource: { imageName: 'VISIBILITY_OFF' } }] }
				}
			}
		});
		const hideMenuBtn = createFakeEl('BUTTON');
		const clickedHideCards = [];
		let activeCard = null;
		hideMenuBtn.addEventListener('click', () => {
			if (activeCard) {
				clickedHideCards.push(activeCard);
				activeCard.parentElement.appendChild(createFakeEl('YTD-NOTIFICATION-MULTI-ACTION-RENDERER'));
			}
			dropdown.style.display = 'none';
		});
		hideMenuItem.appendChild(hideMenuBtn);
		dropdown.appendChild(hideMenuItem);
		popupContainer.appendChild(dropdown);
		docRoot.appendChild(popupContainer);

		function buildSubRichItem(videoId, widthPercent) {
			const richItem = createFakeEl('YTD-RICH-ITEM-RENDERER');
			const card = createFakeEl('YT-LOCKUP-VIEW-MODEL', {
				data: {
					metadata: {
						lockupMetadataViewModel: {
							menuButton: {
								buttonViewModel: {
									onTap: {
										innertubeCommand: {
											showSheetCommand: {
												panelLoadingStrategy: {
													inlineContent: {
														sheetViewModel: {
															content: {
																listViewModel: {
																	listItems: [{
																		listItemViewModel: {
																			title: { content: 'Hide' },
																			leadingImage: { sources: [{ clientResource: { imageName: 'VISIBILITY_OFF' } }] }
																		}
																	}]
																}
															}
														}
													}
												}
											}
										}
									}
								}
							}
						}
					}
				}
			});
			const link = createFakeEl('A', { href: `https://www.youtube.com/watch?v=${videoId}` });
			const progressSeg = createFakeEl('DIV');
			progressSeg.classList.add('ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment');
			progressSeg.style.width = `${widthPercent}%`;
			const meta = createFakeEl('YT-LOCKUP-METADATA-VIEW-MODEL');
			const menuContainer = createFakeEl('DIV');
			menuContainer.classList.add('ytLockupMetadataViewModelMenuButton');
			const nativeBtnWrap = createFakeEl('BUTTON-VIEW-MODEL');
			const nativeBtn = createFakeEl('BUTTON');
			nativeBtn.setAttribute('aria-haspopup', 'menu');
			nativeBtn.addEventListener('click', () => {
				activeCard = card;
				dropdown.style.display = 'block';
			});
			nativeBtnWrap.appendChild(nativeBtn);
			menuContainer.appendChild(nativeBtnWrap);
			meta.appendChild(menuContainer);
			card.appendChild(link);
			card.appendChild(progressSeg);
			card.appendChild(meta);
			richItem.appendChild(card);
			Object.setPrototypeOf(card, FakeElement.prototype);
			return { richItem, card, menuContainer };
		}

		const manualItem = buildSubRichItem('man12345678', 10);
		const partialItem = buildSubRichItem('prt12345678', 85);
		const watchedItem = buildSubRichItem('wat12345678', 92);
		const liveWatchItem = buildSubRichItem('liv12345678', 0);
		docRoot.appendChild(manualItem.richItem);
		docRoot.appendChild(partialItem.richItem);
		docRoot.appendChild(watchedItem.richItem);
		docRoot.appendChild(liveWatchItem.richItem);

		const lsData = {};
		const docListeners = {};
		const sandbox = {
			ImprovedTube: {
				storage: {
					hide_video_buttons: true,
					auto_hide_watched_percent: '90'
				}
			},
			Element: FakeElement,
			location: { pathname: '/feed/subscriptions', search: '' },
			URLSearchParams,
			localStorage: {
				getItem: (k) => (Object.prototype.hasOwnProperty.call(lsData, k) ? lsData[k] : null),
				setItem: (k, v) => { lsData[k] = String(v); }
			},
			window: {
				addEventListener() {}
			},
			document: {
				hidden: false,
				documentElement: docRoot,
				createElement: (tag) => createFakeEl(tag),
				createElementNS: (_ns, tag) => createFakeEl(tag),
				querySelectorAll: (sel) => docRoot.querySelectorAll(sel),
				addEventListener: (type, fn) => {
					docListeners[type] = docListeners[type] || [];
					docListeners[type].push(fn);
				}
			},
			setTimeout,
			console
		};

		vm.runInNewContext(hideVideoJs, sandbox);
		sandbox.ImprovedTube.hideVideoInit();

		// Wait for queued auto-hide on watchedItem (92% >= 90%)
		await new Promise((r) => setTimeout(r, 150));

		expect(clickedHideCards).toContain(watchedItem.card);
		expect(watchedItem.richItem.classList.contains('it-hide-video-dismissed')).toBe(true);
		expect(partialItem.richItem.classList.contains('it-hide-video-dismissed')).toBe(false);
		expect(manualItem.richItem.classList.contains('it-hide-video-dismissed')).toBe(false);

		// Manual click on Hide button should also hide its dismissed container
		manualItem.menuContainer.querySelector('.it-hide-video-button').click();
		await new Promise((r) => setTimeout(r, 150));
		expect(clickedHideCards).toContain(manualItem.card);
		expect(manualItem.richItem.classList.contains('it-hide-video-dismissed')).toBe(true);

		// Watching >= 90% on /watch triggers storage + auto-hide when back on subscriptions
		sandbox.location.pathname = '/watch';
		sandbox.location.search = '?v=liv12345678';
		const moviePlayer = createFakeEl('DIV', {
			id: 'movie_player',
			getVideoData: () => ({ video_id: 'liv12345678', isLive: false })
		});
		const mainVideo = createFakeEl('VIDEO', { duration: 100, currentTime: 91 });
		moviePlayer.appendChild(mainVideo);
		docRoot.appendChild(moviePlayer);
		(docListeners.timeupdate || []).forEach((fn) => fn({ type: 'timeupdate', target: mainVideo }));

		sandbox.location.pathname = '/feed/subscriptions';
		sandbox.location.search = '';
		sandbox.ImprovedTube.hideVideoScan(sandbox.document);
		await new Promise((r) => setTimeout(r, 150));
		expect(clickedHideCards).toContain(liveWatchItem.card);
		expect(liveWatchItem.richItem.classList.contains('it-hide-video-dismissed')).toBe(true);
	});
});
