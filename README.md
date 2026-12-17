# Radioactive
An event management platform with attendance led analytics and insights.

A live demo is available [here](https://group-ea1-engagement-system.onrender.com/login) with username 'bob@example.com' and password 'sam, is a gatekeeper'.

This is a university project and therefore has to have things such as the 'security documentation', 'apps/web/android', 'apps/web/ios' and 'security tests' repositories. These can be ignored by the general user.

## Getting Started
### Requirements
- npm
- python (data simulation only)
- Xcode (ios app only)
- Android Studio (android app only)

### Installation
Install using node package manager:
```sh
npm i
```

#### Data simulation only
All imports are included with python except for the below:
```sh
pip install psycopg2-binary
```

### Running
#### Database Setup
This project requires a PostgreSQL database for the API to use.

To connect your database to the project you should create a .env file in '/apps/api' with the variable names provided in 'example.env'.

You can then add to this file your database connection string and make your own secret.

To seed the database run the following command from the project's root directory:
```sh
npm run db:reset
```

##### Data simulation only
Connecting the data simulation files to your database is similarly easy.

In the 'data simulation' directory create a .env file with the variable names provided in 'example.env' in the same directory.

Fill out your database address, the name of the database at the address and a username and password for it to connect with.

#### Web App & API
To build both the web application and API together run the following command at the project's root directory.
```sh
npm run dev
```

#### Mobile & API
To port the Angular application to an android or ios application we recommend using [Capacitor.js](https://capacitorjs.com/solution/angular) whose documentation is available [here](https://capacitorjs.com/solution/angular).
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

### Data Simulation
Make sure to have followed the steps at 'Database Setup' before running the data simulation script.

To run the script use:
```sh
python main.py
```

## Support
If you run into any issues running Radioactive, please open an issue. Please include all the information we would need to diagnose your issue.

## Liscence
This project is licensed under the [MIT](https://github.com/TabbyWaver/Group_EA1_Engagement_System-/blob/main/LICENSE.txt) license.

## Contributions
This project was done by students of Northumbria University.

**Project Lead:** Alex

**Database:** Yousef

**Data Simulation:** Harris

**Dashboard:** Ekene

**API:** Sam

**Design Lead:** Ethan

**Designs:** Saqer
