import { Component, input, linkedSignal } from '@angular/core';

@Component({
    selector: 'app-selector',
    templateUrl: './selector.html',
    styleUrl: './selector.css',
})
export class Selector {
    items = input<string[]>([]);
    onSelect = input<(item: string) => void>(() => {});

    selected = linkedSignal<string[], string | null>({
        source: this.items,
        computation: (items, prev) =>
            prev?.value && items.includes(prev.value) ? prev.value : items[0] ?? null,
    });

    select(item: string) {
        this.selected.set(item);
        this.onSelect()(item);
    }
}