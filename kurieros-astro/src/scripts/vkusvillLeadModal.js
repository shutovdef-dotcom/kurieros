import { trackOptionalEvent } from './optionalMetrics';

const dialog = document.getElementById('vkusvill-lead-modal');
if (dialog) {
	const form = dialog.querySelector('form');
	const fields = form.elements;
	const fieldset = form.querySelector('fieldset');
	const status = dialog.querySelector('#vv-status');
	const error = dialog.querySelector('#vv-error');
	const done = dialog.querySelector('.vv-primary[data-vv-close]');
	const api = dialog.dataset.api;
	const roles = { auto: 'Автокурьер', bicycle: 'Велокурьер' };
	let selection;
	let available = new Set();
	let pending = false;
	let generation = 0;

	function clear() {
		fieldset.disabled = true;
		form.hidden = true;
		form.reset();
		available.clear();
		fields.pointId.replaceChildren();
		error.textContent = '';
	}

	function finish(message) {
		clear();
		status.textContent = message;
		done.hidden = false;
		if (dialog.open) status.focus();
	}

	async function open(trigger) {
		if (dialog.open) return;
		if (pending) {
			dialog.showModal();
			return;
		}
		const current = ++generation;
		const { applyCity: city, applyTransport: transport, vkusvillPointId } = trigger.dataset;
		const activeChoice = document.querySelector('#vv-map-panel:not([hidden]) .vv-popup [data-vkusvill-point-id]');
		const preferred = vkusvillPointId || (activeChoice?.dataset.applyCity === city &&
			activeChoice.dataset.applyTransport === transport ? activeChoice.dataset.vkusvillPointId : undefined);
		selection = { city, transport };
		clear();
		done.hidden = true;
		dialog.querySelector('#vv-context').textContent = [roles[transport], city].filter(Boolean).join(' · ');
		status.textContent = 'Проверяем доступные точки…';
		dialog.showModal();
		dialog.scrollTop = 0;
		try {
			if (!api || !city || !Object.hasOwn(roles, transport)) throw new Error();
			const url = new URL('/status', api);
			url.searchParams.set('city', city);
			url.searchParams.set('transport', transport);
			const response = await fetch(url, { signal: AbortSignal.timeout(9000), redirect: 'error', cache: 'no-store' });
			const data = await response.json();
			if (generation !== current || !dialog.open) return;
			if (response.status !== 200 || data.accepting !== true || !Array.isArray(data.points) || !data.points.length) throw new Error();
			const points = data.points.map(({ id, address }) => {
				if (!id || !address) throw new Error();
				return new Option(address, String(id));
			});
			available = new Set(points.map(option => option.value));
			fields.pointId.replaceChildren(new Option('Выберите адрес', ''), ...points);
			if (available.has(preferred)) fields.pointId.value = preferred;
			status.textContent = preferred && !available.has(preferred)
				? 'По выбранному адресу приём закрыт. Выберите другую точку.' : '';
			fieldset.disabled = false;
			form.hidden = false;
		} catch {
			if (current === generation) finish('Сейчас анкета недоступна. Попробуйте позже или выберите другую вакансию.');
		}
	}

	fields.pointId.addEventListener('change', () => { status.textContent = ''; });
	document.addEventListener('click', event => {
		const trigger = event.target instanceof Element && event.target.closest('[data-lead-form-type="vkusvill"]');
		if (!trigger) return;
		event.preventDefault();
		open(trigger);
	});
	dialog.querySelectorAll('[data-vv-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
	dialog.addEventListener('close', () => {
		generation++;
		clear();
	});

	form.addEventListener('submit', async event => {
		event.preventDefault();
		if (pending || form.hidden || fieldset.disabled || !form.reportValidity()) return;
		const values = new FormData(form);
		const get = key => String(values.get(key) || '').trim();
		const name = get('name').replace(/\s+/gu, ' ');
		const citizenship = get('citizenship');
		const phone = get('phone');
		const invalid = (field, message) => {
			error.textContent = message;
			fields.namedItem(field).focus();
		};
		if (!available.has(get('pointId'))) return invalid('pointId', 'Выберите доступную точку.');
		if (!/^\p{L}[\p{L}’'\-]*(?: \p{L}[\p{L}’'\-]*)+$/u.test(name)) return invalid('name', 'Укажите фамилию и имя через пробел.');
		if (!/^[\p{L}][\p{L} .’'()\-]*$/u.test(citizenship)) return invalid('citizenship', 'Укажите страну гражданства.');
		if (!/^(?:\+7|7|8)?\d{10}$/.test(phone.replace(/[ ()-]/g, ''))) return invalid('phone', 'Проверьте номер телефона.');
		const body = JSON.stringify({ ...selection, name, citizenship, phone, inn: get('inn'), pointId: get('pointId'), consent: fields.consent.checked && fields.authorize.checked });
		pending = true;
		error.textContent = '';
		fieldset.disabled = true;
		form.hidden = true;
		status.textContent = 'Отправляем заявку во ВкусВилл…';
		status.focus();
		const unknown = 'Подтверждения от ВкусВилла нет. Заявка могла поступить. Не отправляйте её повторно до уточнения статуса.';
		try {
			const response = await fetch(api, {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
				redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(60000),
			});
			const data = await response.json();
			if (response.status === 200 && data.ok === true) {
				finish('ВкусВилл получил анкету. При звонке уточните условия работы и способ доставки.');
				trackOptionalEvent('vkusvill_lead_accepted', { company: 'ВкусВилл', city: selection.city, transport: selection.transport });
			} else if (response.status === 400 && dialog.open && fields.pointId.options.length) {
				status.textContent = '';
				fieldset.disabled = false;
				form.hidden = false;
				invalid('inn', 'Проверьте ИНН и остальные поля анкеты.');
			} else if (response.status === 409) finish('За последние 24 часа уже была попытка отправки. Уточните статус у ВкусВилла.');
			else if (response.status === 429) finish('Слишком много попыток. Попробуйте позже.');
			else if (response.status === 503) finish('Приём заявок временно закрыт. Попробуйте позже.');
			else if (response.status === 422) finish('ВкусВилл не принял анкету. Проверьте условия вакансии.');
			else finish(unknown);
		} catch {
			finish(unknown);
		} finally {
			pending = false;
		}
	});
}
