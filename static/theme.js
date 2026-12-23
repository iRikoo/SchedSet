// Theme: runs before first paint so the page never flashes the wrong one. It also handles
// the Light / Dark / System buttons, so they work even if the app is slow or fails to load.
// Kept in plain old JavaScript for the same reason. src/lib/theme.ts only listens to it.
// It is a separate file because the security policy blocks scripts written inside the page.
(function () {
	var root = document.documentElement;
	var systemDark = matchMedia('(prefers-color-scheme: dark)');
	var choice;
	try {
		choice = localStorage.getItem('theme');
	} catch (e) {}
	if (choice !== 'light' && choice !== 'dark') choice = 'system';

	function apply() {
		var dark = choice === 'dark' || (choice === 'system' && systemDark.matches);
		root.dataset.themeChoice = choice;
		root.dataset.theme = dark ? 'dark' : 'light';
		root.style.colorScheme = root.dataset.theme;
	}

	function markPressed() {
		var buttons = document.querySelectorAll('button[data-choice]');
		for (var i = 0; i < buttons.length; i++) {
			var pressed = buttons[i].getAttribute('data-choice') === choice;
			buttons[i].setAttribute('aria-pressed', String(pressed));
		}
	}

	apply();
	document.addEventListener('DOMContentLoaded', markPressed);

	document.addEventListener('click', function (event) {
		var button = event.target.closest && event.target.closest('button[data-choice]');
		if (!button) return;
		choice = button.getAttribute('data-choice');
		try {
			localStorage.setItem('theme', choice);
		} catch (e) {} // storage is blocked: the choice lasts until the page is closed
		apply();
		markPressed();
		document.dispatchEvent(new Event('themechange'));
	});

	// Safari before 14 only has addListener
	if (systemDark.addEventListener) systemDark.addEventListener('change', apply);
	else systemDark.addListener(apply);
})();
