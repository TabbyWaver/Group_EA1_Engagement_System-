import { Component, ElementRef, input, linkedSignal, viewChildren } from '@angular/core';

@Component({
    selector: 'app-selector',
    templateUrl: './selector.html',
    styleUrl: './selector.css',
})
export class Selector {
    items = input<string[]>([]);
    ariaLabel = input<string>('Options');
    onSelect = input<(item: string) => void>(() => {});
    private optionButtons = viewChildren<ElementRef<HTMLButtonElement>>('optionButton');

    selected = linkedSignal<string[], string | null>({
        source: this.items,
        computation: (items, prev) =>
            prev?.value && items.includes(prev.value) ? prev.value : items[0] ?? null,
    });

    select(item: string) {
        this.selected.set(item);
        this.onSelect()(item);
    }

    onKeydown(event: KeyboardEvent, index: number) {
        const list = this.items();
        if (list.length === 0) return;

        let nextIndex: number | null = null;
        switch (event.key) {
            case 'ArrowRight':
            case 'ArrowDown':
                nextIndex = (index + 1) % list.length;
                break;
            case 'ArrowLeft':
            case 'ArrowUp':
                nextIndex = (index - 1 + list.length) % list.length;
                break;
            case 'Home':
                nextIndex = 0;
                break;
            case 'End':
                nextIndex = list.length - 1;
                break;
            default:
                return;
        }

        event.preventDefault();
        this.select(list[nextIndex]);
        this.optionButtons()[nextIndex]?.nativeElement.focus();
    }
}
