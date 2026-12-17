# Radioactive
An event management platform with attendance led analytics and insights.

A live demo is available at https://group-ea1-engagement-system.onrender.com/login with username 'bob@example.com' and password 'sam, is a gatekeeper'.

## Requirements

## Build
### Web App & API
To build both the web application and API together run the following command at the project's root directory.
```sh
npm run dev
```

### Mobile & API
To port the Angular application to an android or ios application we recommend using (Capacitor.js)[https://capacitorjs.com/solution/angular] whose documentation is available (here)[https://capacitorjs.com/solution/angular].
For the version included though we advise using 
```sh
ng build -c production
```
instead of
```sh
ng build --prod
```
as the latter was removed from the included version.
A warning will occur due to configured size limits however this is okay to ignare in this scenario.

To run the API use the following command executed at the project's root directory.
```sh
npm run dev -w apps/api
```

### Database Setup


## Getting Started

## Testing

## Support
If you run into any issues running Radioactive, please open an issue. Please include all the information we would need to diagnose your issue.

## Liscence
Feel free to adapt or use this work however you see fit.

## Contributions
This project was done by students of Northumbria University.
MAKE THESE LINKS
**Project Lead:** Alex
**Database:** Yousef
**Data Simulation:** Harris
**Dashboard: **Ekene
**API:** Sam
**Design Lead:** Ethan
**Designs:** Saqer
