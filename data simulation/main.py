from config import load_config

cur = None

def executeSQL(query):
    if not cur return 1
    try:
        cur.execute('[SQL queries]')
        return 0
    except:
        return 1


if __name__ == '__main__':
    config = load_config()
    conn = connect(config)
    cur = conn.cursor()

    executeSQL('SELECT 1 AS ok;')

    # SQL to get event start and end dates
    # SQL statement to get rooms
    # For each room
    #   SQL statement to add multiple occupancy timestamps per room