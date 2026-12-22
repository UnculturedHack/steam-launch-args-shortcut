import { ReactNode } from 'react';
import { createRoot } from "react-dom/client";

export function renderComponent(parent: Element, component: ReactNode, anchor?: Element, className : string = "") {
	const container = window.document.createElement('div');
    container.className = className;
	createRoot(container).render(component);
	if (anchor) {
		anchor.insertAdjacentElement("afterend", container);
	} else {
		parent.appendChild(container);
	}
}

export function log(...args: any[]) {
  	window.console.log('[Launch-Ops-Shortcut]', ...args);
}

export function waitForElement(root: Element, selector: string, timeoutMs = 5000): Promise<Element | null> {
    const existing = root.querySelector(selector);
    if (existing) {
        return Promise.resolve(existing);
    } 

    return new Promise((resolve) => {
        const observer = new MutationObserver(() => {
            const element = root.querySelector(selector);
            if (element) {
                finish(element);
            }
        });

        const timeoutId = window.setTimeout(() => finish(null), timeoutMs);

        function finish(element: Element | null) {
            observer.disconnect();
            window.clearTimeout(timeoutId);
            resolve(element);
        }

        observer.observe(root, { childList: true, subtree: true });
    });
}

export function waitForAllElements(root: Element, selector: string, timeoutMs = 5000): Promise<NodeListOf<Element> | null> {
    const existing = root.querySelectorAll(selector);
    if (existing) {
        return Promise.resolve(existing);
    }
    
    return new Promise((resolve) => {
        const observer = new MutationObserver(() => {
            const elements = root.querySelectorAll(selector);
            if (elements) {
                finish(elements);
            }
        });

        const timeoutId = window.setTimeout(() => finish(null), timeoutMs);

        function finish(elements: NodeListOf<Element> | null) {
            observer.disconnect();
            window.clearTimeout(timeoutId);
            resolve(elements);
        }

        observer.observe(root, {childList: true, subtree: true});
    });
}