import { Component, Input } from '@angular/core';

export interface ListItem {
    title: string;
    description: string;
    colour: string;
    url: string;
}

@Component({
    imports: [],
    standalone: true,
    selector: 'app-list',
    styleUrl: './list.css',
    templateUrl: './list.html',
})
export class List {
    @Input() title = '';
    @Input() items: ListItem[] = [];
}
